import "server-only";
import { getDb } from "@/lib/db";
import { audit } from "@/lib/audit";
import { decryptSecret } from "@/lib/crypto";
import { ALLOWED_DOMAIN } from "@/auth.config";
import { ownerName } from "@/lib/format";
import { externalEmails, buildIndex, matchAccount, GR_INTERNAL } from "@/lib/granolaMatch";
import { createAccountNote, notionInventory, NotionNoteError } from "@/lib/notion/notes";

/**
 * Granola → Notion → CRM (spec GRANOLA-NOTION-CRM-integration) : lecture des réunions via l'API publique Granola
 * (clé personnelle `grn_…` de chaque utilisateur, chiffrée), reconnaissance du client par les emails des participants,
 * puis pour chaque réunion : une ligne dans la base de notes Notion du compte (participants + résumé Granola) et une
 * interaction RDV sur les contacts présents, liée à la note. Client non reconnu, compte ambigu, pas de page ou de base
 * Notion, erreur → réunion « à rattacher » (pending) dans Admin › Granola. Jamais la transcription.
 * Déclencheurs : webhook signé (note.generated), synchro à l'usage (3 h au plus par utilisateur), « Synchroniser maintenant ».
 */
const API = "https://public-api.granola.ai/v1";
const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export type Note = { id: string; title: string; date: string; summary: string; emails: string[]; names: Record<string, string>; owner: string; url: string };
export type Outcome = "created" | "pending" | "skipped" | "known" | "nosummary";
export const SYNC_EVERY_MIN = 180;

const str = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
const mail = (v: unknown): string => str(v).toLowerCase().trim();
function toNote(raw: Record<string, unknown>): Note {
  const names: Record<string, string> = {}; const emails = new Set<string>();
  for (const p of (raw.attendees as { name?: string | null; email?: string }[] | undefined) ?? []) { const e = mail(p.email); if (!/@/.test(e)) continue; emails.add(e); if (p.name) names[e] = str(p.name); }
  const cal = (raw.calendar_event as { invitees?: { email?: string }[]; scheduled_start_time?: string } | null) ?? null;
  for (const i of cal?.invitees ?? []) { const e = mail(i.email); if (/@/.test(e)) emails.add(e); }
  const owner = mail((raw.owner as { email?: string } | undefined)?.email);
  const date = str(cal?.scheduled_start_time || raw.created_at).slice(0, 10);
  const summary = typeof raw.summary_markdown === "string" && raw.summary_markdown.trim() ? raw.summary_markdown : str(raw.summary_text);
  return { id: str(raw.id), title: str(raw.title).trim(), date, summary: summary.trim(), emails: [...emails], names, owner, url: str(raw.web_url) || `https://notes.granola.ai/d/${encodeURIComponent(str(raw.id))}` };
}

class GranolaError extends Error { constructor(public status: number, msg: string) { super(msg); } }
async function api(key: string, path: string): Promise<Record<string, unknown> | null> {
  const r = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${key}` }, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new GranolaError(r.status, `Granola HTTP ${r.status}${r.status === 401 || r.status === 403 ? " : clé refusée (Mon profil → Granola)" : r.status === 429 ? " : trop de requêtes, réessaie dans une minute" : ""}`);
  return (await r.json()) as Record<string, unknown>;
}
/** Détail d'une note (null si la clé ne la voit pas). */
export async function fetchNote(key: string, id: string): Promise<Note | null> {
  const j = await api(key, `/notes/${encodeURIComponent(id)}`);
  return j ? toNote(j) : null;
}
/** §3.2 : notes depuis `since`, 50 par page, 4 pages au plus, `max` réunions au plus ; ids `evt_…` et notes connues ignorés. */
export async function fetchNotes(key: string, since: Date, skip: Set<string>, max = 30): Promise<Note[]> {
  const out: Note[] = []; let cursor = "";
  for (let page = 0; page < 4 && out.length < max; page++) {
    const q = new URLSearchParams({ created_after: since.toISOString(), page_size: "50" }); if (cursor) q.set("cursor", cursor);
    const j = await api(key, `/notes?${q}`); if (!j) break;
    for (const n of (j.notes as Record<string, unknown>[] | undefined) ?? []) {
      if (out.length >= max) break;
      const id = str(n.id); if (!id || /^evt_/.test(id) || skip.has(id) || n.deleted_at) continue;
      const full = await fetchNote(key, id); if (full) out.push(full);
      await new Promise((res) => setTimeout(res, 250));
    }
    cursor = str(j.cursor); if (!j.hasMore || !cursor) break;
  }
  return out;
}

export type SyncReport = { fetched: number; created: number; pending: number; skipped: number; nosummary: number; error?: string; message?: string };
const empty = (): SyncReport => ({ fetched: 0, created: 0, pending: 0, skipped: 0, nosummary: 0 });
async function userKey(code: string): Promise<string | null> {
  const u = await getDb().user.findUnique({ where: { code }, select: { granolaApiKeyEnc: true } });
  return u?.granolaApiKeyEnc ? decryptSecret(u.granolaApiKeyEnc) : null;
}
async function lastSync(me: string): Promise<string | undefined> {
  return (((await getDb().appSetting.findUnique({ where: { key: "granola" } }))?.value as { last?: Record<string, string> } | null)?.last ?? {})[me];
}
export async function markSynced(me: string): Promise<void> {
  const db = getDb();
  const cur = ((await db.appSetting.findUnique({ where: { key: "granola" } }))?.value as { last?: Record<string, string> } | null)?.last ?? {};
  const value = { last: { ...cur, [me]: new Date().toISOString() } };
  await db.appSetting.upsert({ where: { key: "granola" }, create: { key: "granola", value }, update: { value } });
}

/** §3 : synchronisation des réunions d'un utilisateur (fenêtre : dernière analyse − 2 j, sinon 21 j ; 30 réunions au plus). */
export async function syncGranola(me: string): Promise<SyncReport> {
  const db = getDb(); const rep = empty();
  const key = await userKey(me);
  if (!key) return { ...rep, error: `Granola n'est pas connecté pour ${ownerName(me)} : enregistre ta clé API personnelle dans Mon profil.` };
  const last = await lastSync(me);
  const since = last ? new Date(new Date(last).getTime() - 2 * 86_400_000) : new Date(Date.now() - 21 * 86_400_000);
  const known = new Set((await db.granolaMeeting.findMany({ where: { status: { not: "new" } }, select: { id: true } })).map((x) => x.id));
  let notes: Note[];
  try { notes = await fetchNotes(key, since, known); } catch (e) { return { ...rep, error: (e as Error).message }; }
  rep.fetched = notes.length;
  for (const n of notes) {
    const r = await processNote(me, n);
    if (r === "created") rep.created++; else if (r === "pending") rep.pending++; else if (r === "skipped") rep.skipped++; else if (r === "nosummary") rep.nosummary++;
  }
  await markSynced(me);
  rep.message = `${rep.created ? `${rep.created} compte${rep.created > 1 ? "s" : ""}-rendu${rep.created > 1 ? "s" : ""} ajouté${rep.created > 1 ? "s" : ""} dans Notion et le CRM` : "Aucune nouvelle réunion client"}${rep.pending ? ` · ${rep.pending} à rattacher` : ""}${rep.skipped ? ` · ${rep.skipped} interne${rep.skipped > 1 ? "s" : ""}` : ""}${rep.nosummary ? ` · ${rep.nosummary} sans résumé (reprise au prochain passage)` : ""}`;
  return rep;
}

const running = new Set<string>();
/** Synchronisation à l'usage : au plus une analyse par utilisateur toutes les 3 h (spec §3.1), en arrière-plan. */
export async function syncIfStale(me: string, minutes = SYNC_EVERY_MIN): Promise<void> {
  if (running.has(me)) return;
  const u = await getDb().user.findUnique({ where: { code: me }, select: { granolaApiKeyEnc: true } }); if (!u?.granolaApiKeyEnc) return;
  const last = await lastSync(me);
  if (last && Date.now() - new Date(last).getTime() < minutes * 60_000) return;
  running.add(me);
  try { await markSynced(me); await syncGranola(me); } catch { /* visible dans Admin au prochain passage */ } finally { running.delete(me); }
}

/** Webhook : retrouve l'utilisateur qui voit la note (propriétaire d'abord), puis la traite ; une note modifiée non traitée est rafraîchie. */
export async function handleNoteEvent(noteId: string, kind: "generated" | "edited"): Promise<Outcome | "nokey" | "notfound"> {
  const db = getDb();
  const users = await db.user.findMany({ where: { granolaApiKeyEnc: { not: null } }, select: { code: true, email: true, granolaApiKeyEnc: true } });
  if (!users.length) return "nokey";
  let note: Note | null = null, me = "";
  for (const u of users) { note = await fetchNote(decryptSecret(u.granolaApiKeyEnc!), noteId); if (note) { me = u.code; break; } }
  if (!note) return "notfound";
  const owner = users.find((u) => (u.email ?? "").toLowerCase() === note!.owner); if (owner) me = owner.code;
  if (kind === "edited") {
    const m = await db.granolaMeeting.findUnique({ where: { id: noteId }, select: { status: true } });
    if (m && m.status !== "done") { await db.granolaMeeting.update({ where: { id: noteId }, data: { title: note.title, summary: note.summary.slice(0, 12000) } }); return "known"; }
    if (m) return "known";
  }
  return processNote(me, note);
}

/** §4 : reconnaissance du client puis création (§5) ou mise en attente. Une réunion sans résumé n'est pas enregistrée. */
export async function processNote(me: string, n: Note): Promise<Outcome> {
  const db = getDb();
  if (!n.id) return "known";
  const existing = await db.granolaMeeting.findUnique({ where: { id: n.id }, select: { status: true } });
  if (existing && existing.status !== "new") return "known";
  const internal = [...GR_INTERNAL, ALLOWED_DOMAIN, ...(await db.user.findMany({ select: { email: true } })).map((x) => (x.email ?? "").split("@")[1]).filter(Boolean)];
  const ext = externalEmails(n.emails, internal);
  const base = { title: n.title, date: n.date ? new Date(n.date) : new Date(), externalEmails: ext, ownerCode: me, fetchedAt: new Date(), extra: { url: n.url, names: n.names } };
  if (!ext.length) { await db.granolaMeeting.upsert({ where: { id: n.id }, create: { id: n.id, ...base, status: "skipped", reason: "Réunion interne", processedAt: new Date() }, update: { status: "skipped", reason: "Réunion interne", processedAt: new Date() } }); return "skipped"; }
  if (!n.summary.trim()) return "nosummary";
  const idx = buildIndex(await db.contact.findMany({ where: { deletedAt: null, email: { not: "" } }, select: { id: true, email: true, accountId: true } }));
  const m = matchAccount(ext, idx);
  if (!m.accountId) {
    const names = m.candidates?.length ? (await db.account.findMany({ where: { id: { in: m.candidates } }, select: { id: true, name: true } })) : [];
    const why = m.candidates?.length ? `Plusieurs comptes possibles : ${m.candidates.map((id) => names.find((a) => a.id === id)?.name ?? id).join(", ")}` : m.why ?? "Client non reconnu";
    await db.granolaMeeting.upsert({ where: { id: n.id }, create: { id: n.id, ...base, summary: n.summary.slice(0, 12000), status: "pending", candidateAccountIds: m.candidates ?? [], reason: why }, update: { ...base, summary: n.summary.slice(0, 12000), status: "pending", candidateAccountIds: m.candidates ?? [], reason: why } });
    return "pending";
  }
  await db.granolaMeeting.upsert({ where: { id: n.id }, create: { id: n.id, ...base, summary: n.summary.slice(0, 12000), status: "new", accountId: m.accountId, contactIds: m.contactIds ?? [] }, update: { ...base, summary: n.summary.slice(0, 12000), status: "new", accountId: m.accountId, contactIds: m.contactIds ?? [] } });
  return (await createGranolaNote(me, n.id, m.accountId, m.contactIds ?? [])) ? "created" : "pending";
}

/**
 * §5 : note Notion (ligne de la base de notes du compte) + lien note → contacts + interaction RDV + statut des contacts,
 * puis réunion `done`. Transition atomique new/pending → creating (pas de doublon si deux synchros se chevauchent).
 * En cas d'échec : `pending` avec la raison ; résultat incertain (délai dépassé) : pending aussi, sans recréation automatique.
 */
export async function createGranolaNote(me: string, meetingId: string, accountId: string, contactIdsIn: string[]): Promise<boolean> {
  const db = getDb();
  const lock = await db.granolaMeeting.updateMany({ where: { id: meetingId, status: { in: ["new", "pending", "proposed"] } }, data: { status: "creating" } });
  if (lock.count !== 1) return false;
  const m = await db.granolaMeeting.findUnique({ where: { id: meetingId } }); if (!m) return false;
  const a = await db.account.findFirst({ where: { id: accountId, deletedAt: null }, select: { id: true, name: true } });
  const fail = async (why: string) => { await db.granolaMeeting.update({ where: { id: meetingId }, data: { status: "pending", reason: why, accountId: a?.id ?? null } }); return false; };
  if (!a) return fail("Compte introuvable");
  const cts = await db.contact.findMany({ where: { id: { in: contactIdsIn }, accountId: a.id, deletedAt: null }, select: { id: true, firstName: true, lastName: true, title: true, email: true, status: true } });
  const by = m.ownerCode || me;
  const known = new Set(cts.map((c) => c.email.toLowerCase()));
  const lines = [...cts.map((c) => `- ${`${c.firstName} ${c.lastName}`.trim()}${c.title ? " — " + c.title : ""} (${a.name})`), ...m.externalEmails.filter((e) => !known.has(e.toLowerCase())).map((e) => `- ${e}`), `- ${ownerName(by)} (SecondBrain)`];
  const url = (m.extra as { url?: string }).url || `https://notes.granola.ai/d/${encodeURIComponent(meetingId)}`;
  const markdown = `## Participants\n${lines.join("\n")}\n\n## Résumé (Granola)\n${(m.summary || "_Résumé indisponible dans Granola_").trim()}\n\n[Voir la réunion dans Granola](${url})\n`;
  const date = m.date ? m.date.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
  let note: Awaited<ReturnType<typeof createAccountNote>>;
  try { note = await createAccountNote({ accountId: a.id, accountName: a.name, title: m.title || "Réunion", date, markdown }); }
  catch (e) { return fail(e instanceof NotionNoteError && e.code !== "api" ? e.message : `Création Notion impossible : ${(e as Error).message}`); }
  const contactIds = cts.map((c) => c.id); const ixId = uid("x-");
  await db.$transaction(async (tx) => {
    await tx.notionNoteLink.upsert({ where: { accountId_pageKey: { accountId: a.id, pageKey: note.pageKey } }, create: { accountId: a.id, pageKey: note.pageKey, contactIds }, update: { contactIds } });
    if (contactIds.length) {
      const ix = await tx.interaction.create({ data: { id: ixId, accountId: a.id, date: new Date(date), type: "RDV", text: (m.title || "Réunion").slice(0, 300), title: (m.title || "Réunion").slice(0, 300), notionUrl: note.url, authorCode: by, approved: false, source: "granola", granolaId: meetingId, participants: { create: contactIds.map((contactId, i) => ({ contactId, isPrimary: i === 0 })) } } });
      await audit(tx, { userCode: me, entity: "interaction", entityId: ixId, action: "create", after: ix });
      const toContact = cts.filter((c) => c.status === "Pas adressé").map((c) => c.id);
      if (toContact.length) await tx.contact.updateMany({ where: { id: { in: toContact } }, data: { status: "Contacté" } });
    }
    await tx.granolaMeeting.update({ where: { id: meetingId }, data: { status: "done", accountId: a.id, contactIds, notionUrl: note.url, summary: "", reason: "", processedAt: new Date(), extra: { ...(m.extra as object), interactionId: contactIds.length ? ixId : null, db: note.dbTitle } } });
  });
  console.info(`[granola] note créée · ${a.name} · base « ${note.dbTitle}» · ${note.url} · ${contactIds.length} contact(s)`);
  await notionInventory(a.id, true).catch(() => {});
  return true;
}

/** Admin › À rattacher › « Créer la note » : §5 sur le compte choisi, contacts = ceux du compte dont l'email figure parmi les emails externes. */
export async function attachMeeting(me: string, meetingId: string, accountId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = getDb();
  const m = await db.granolaMeeting.findUnique({ where: { id: meetingId } }); if (!m) return { ok: false, error: "Réunion introuvable" };
  if (m.status === "done") return { ok: false, error: "Note déjà créée pour cette réunion" };
  const cts = m.externalEmails.length ? await db.contact.findMany({ where: { deletedAt: null, accountId, email: { in: m.externalEmails, mode: "insensitive" } }, select: { id: true } }) : [];
  if (m.status === "skipped") await db.granolaMeeting.update({ where: { id: meetingId }, data: { status: "pending" } });
  const ok = await createGranolaNote(me, meetingId, accountId, cts.map((c) => c.id));
  if (ok) return { ok: true };
  const after = await db.granolaMeeting.findUnique({ where: { id: meetingId }, select: { reason: true } });
  return { ok: false, error: after?.reason || "Création impossible" };
}
