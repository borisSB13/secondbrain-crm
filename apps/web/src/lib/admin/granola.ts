import "server-only";
import { getDb } from "@/lib/db";
import { audit } from "@/lib/audit";
import { decryptSecret } from "@/lib/crypto";
import { ALLOWED_DOMAIN } from "@/auth.config";
import { emailDomain, nameKey, isHtmlNote, mdToHtml } from "@sbcrm/core";
import { chooseAwaiting, type Awaiting } from "@/lib/granolaMatch";

/**
 * Granola (brief §7.3) : lecture des notes via l'API publique v1 (clé personnelle `grn_…` de chaque utilisateur,
 * stockée chiffrée), reconnaissance du client (email des participants, sinon domaine), puis :
 * - un RDV avec le résumé Granola est créé automatiquement sur le compte, avec les contacts présents ;
 * - s'il existe déjà une interaction le même jour sur ce compte, rien n'est écrit : la réunion attend en
 *   « proposition » (ajouter le résumé à cette note, ou créer un RDV séparé) dans Admin › Granola et sur la fiche du compte.
 * Déclencheurs : webhook signé (`/api/webhooks/granola`, note.generated), synchronisation à l'usage (toutes les
 * 15 min quand quelqu'un utilise l'app) et « Synchroniser maintenant ».
 */
const API = "https://public-api.granola.ai/v1";
const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export type Note = { id: string; title: string; date: string; summary: string; emails: string[]; names: Record<string, string>; owner: string; url: string };
export type Outcome = "created" | "proposed" | "pending" | "skipped" | "known" | "attached";

const str = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
const mail = (v: unknown): string => str(v).toLowerCase().trim();
function toNote(raw: Record<string, unknown>): Note {
  const names: Record<string, string> = {}; const emails = new Set<string>();
  for (const p of (raw.attendees as { name?: string | null; email?: string }[] | undefined) ?? []) { const e = mail(p.email); if (!/@/.test(e)) continue; emails.add(e); if (p.name) names[e] = str(p.name); }
  const cal = (raw.calendar_event as { invitees?: { email?: string }[]; organiser?: string; scheduled_start_time?: string } | null) ?? null;
  for (const i of cal?.invitees ?? []) { const e = mail(i.email); if (/@/.test(e)) emails.add(e); }
  const owner = mail((raw.owner as { email?: string } | undefined)?.email);
  const date = str(cal?.scheduled_start_time || raw.created_at).slice(0, 10);
  const summary = typeof raw.summary_markdown === "string" && raw.summary_markdown.trim() ? raw.summary_markdown : str(raw.summary_text);
  return { id: str(raw.id), title: str(raw.title).trim(), date, summary: summary.trim(), emails: [...emails], names, owner, url: str(raw.web_url) };
}

class GranolaError extends Error { constructor(public status: number, msg: string) { super(msg); } }
async function api(key: string, path: string): Promise<Record<string, unknown> | null> {
  const r = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${key}` }, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new GranolaError(r.status, `Granola HTTP ${r.status}${r.status === 401 || r.status === 403 ? " : clé refusée (Mon profil → Granola)" : r.status === 429 ? " : trop de requêtes, réessaie dans une minute" : ""}`);
  return (await r.json()) as Record<string, unknown>;
}

/** Détail d'une note (null si la clé ne la voit pas ou si le résumé n'est pas encore généré). */
export async function fetchNote(key: string, id: string): Promise<Note | null> {
  const j = await api(key, `/notes/${encodeURIComponent(id)}`);
  return j ? toNote(j) : null;
}

/** Notes récentes (les plus récentes d'abord, 30 par page) puis détail de chacune des nouvelles. */
export async function fetchNotes(key: string, since: Date, skip: Set<string>, max = 30): Promise<Note[]> {
  const out: Note[] = []; let cursor = "";
  for (let page = 0; page < 5 && out.length < max; page++) {
    const q = new URLSearchParams({ created_after: since.toISOString(), page_size: "30" }); if (cursor) q.set("cursor", cursor);
    const j = await api(key, `/notes?${q}`); if (!j) break;
    for (const n of (j.notes as Record<string, unknown>[] | undefined) ?? []) {
      if (out.length >= max) break;
      const id = str(n.id); if (!id || skip.has(id) || n.deleted_at) continue;
      const full = await fetchNote(key, id); if (full) out.push(full);
      await new Promise((res) => setTimeout(res, 250));
    }
    cursor = str(j.cursor); if (!j.hasMore || !cursor) break;
  }
  return out;
}

export type SyncReport = { fetched: number; created: number; attached: number; proposed: number; pending: number; skipped: number; error?: string };
const empty = (): SyncReport => ({ fetched: 0, created: 0, attached: 0, proposed: 0, pending: 0, skipped: 0 });

async function userKey(code: string): Promise<string | null> {
  const u = await getDb().user.findUnique({ where: { code }, select: { granolaApiKeyEnc: true } });
  return u?.granolaApiKeyEnc ? decryptSecret(u.granolaApiKeyEnc) : null;
}

/** Synchronisation des notes d'un utilisateur (3 dernières semaines, 30 notes au plus par passage). */
export async function syncGranola(me: string): Promise<SyncReport> {
  const db = getDb(); const rep = empty();
  const key = await userKey(me);
  if (!key) return { ...rep, error: "Aucune clé Granola enregistrée dans Mon profil." };
  const since = new Date(Date.now() - 21 * 86_400_000);
  const known = new Set((await db.granolaMeeting.findMany({ where: { fetchedAt: { gte: new Date(since.getTime() - 7 * 86_400_000) } }, select: { id: true } })).map((x) => x.id));
  let notes: Note[];
  try { notes = await fetchNotes(key, since, known); } catch (e) { return { ...rep, error: (e as Error).message }; }
  rep.fetched = notes.length;
  for (const n of notes) {
    const r = await processNote(me, n);
    if (r === "created") rep.created++; else if (r === "attached") rep.attached++; else if (r === "proposed") rep.proposed++; else if (r === "pending") rep.pending++; else if (r === "skipped") rep.skipped++;
  }
  await markSynced(me);
  return rep;
}

export async function markSynced(me: string): Promise<void> {
  const db = getDb();
  const cur = ((await db.appSetting.findUnique({ where: { key: "granola" } }))?.value as { last?: Record<string, string> } | null)?.last ?? {};
  const value = { last: { ...cur, [me]: new Date().toISOString() } };
  await db.appSetting.upsert({ where: { key: "granola" }, create: { key: "granola", value }, update: { value } });
}

const running = new Set<string>();
/**
 * Synchronisation à l'usage : appelée à chaque page servie (en arrière-plan), ne fait quelque chose
 * que si l'utilisateur a une clé et que sa dernière synchro date de plus de 15 minutes.
 */
export async function syncIfStale(me: string, minutes = 15): Promise<void> {
  if (running.has(me)) return;
  const db = getDb();
  const u = await db.user.findUnique({ where: { code: me }, select: { granolaApiKeyEnc: true } }); if (!u?.granolaApiKeyEnc) return;
  const last = (((await db.appSetting.findUnique({ where: { key: "granola" } }))?.value as { last?: Record<string, string> } | null)?.last ?? {})[me];
  if (last && Date.now() - new Date(last).getTime() < minutes * 60_000) return;
  running.add(me);
  try { await markSynced(me); await syncGranola(me); } catch { /* journalisé côté Admin au prochain passage */ } finally { running.delete(me); }
}

/** Webhook : retrouve l'utilisateur qui voit la note (propriétaire d'abord), puis la traite. */
export async function handleNoteEvent(noteId: string, kind: "generated" | "edited"): Promise<Outcome | "nokey" | "notfound"> {
  const db = getDb();
  const users = await db.user.findMany({ where: { granolaApiKeyEnc: { not: null } }, select: { code: true, email: true, granolaApiKeyEnc: true } });
  if (!users.length) return "nokey";
  let note: Note | null = null, me = "";
  for (const u of users) { note = await fetchNote(decryptSecret(u.granolaApiKeyEnc!), noteId); if (note) { me = u.code; break; } }
  if (!note) return "notfound";
  const owner = users.find((u) => (u.email ?? "").toLowerCase() === note!.owner); if (owner) me = owner.code;
  if (kind === "edited") return refreshNote(me, note);
  return processNote(me, note);
}

/** Résumé modifié dans Granola : mis à jour dans le RDV s'il vient de Granola et n'a pas été retouché dans le CRM. */
async function refreshNote(me: string, n: Note): Promise<Outcome> {
  const db = getDb();
  const m = await db.granolaMeeting.findUnique({ where: { id: n.id } });
  if (!m) return processNote(me, n);
  if (m.status !== "done") { await db.granolaMeeting.update({ where: { id: n.id }, data: { title: n.title, summary: n.summary.slice(0, 20000) } }); return "known"; }
  const ix = await db.interaction.findFirst({ where: { granolaId: n.id, deletedAt: null } });
  if (ix && ix.source === "granola" && !ix.editedAt) await db.interaction.update({ where: { id: ix.id }, data: { body: noteBody(n), title: (n.title || ix.title).slice(0, 300), version: { increment: 1 } } });
  await db.granolaMeeting.update({ where: { id: n.id }, data: { title: n.title, summary: n.summary.slice(0, 20000) } });
  return "known";
}

function noteBody(n: Note): string {
  const parts = [n.summary || "_Résumé Granola vide._"];
  if (n.url) parts.push(`---\n[Ouvrir la note dans Granola ↗](${n.url})`);
  return parts.join("\n\n").slice(0, 60000);
}

/** Reconnaissance du client puis création du RDV, proposition ou mise en attente. Idempotent (une note = une ligne granola_meetings). */
export async function processNote(me: string, n: Note): Promise<Outcome> {
  const db = getDb();
  if (!n.id || (await db.granolaMeeting.findUnique({ where: { id: n.id }, select: { id: true } }))) return "known";
  // Note démarrée depuis le CRM avec le bouton Granola : le résumé y est ajouté sans passer par une proposition.
  const waiting = await awaitingNote(me, n);
  if (waiting) {
    await db.granolaMeeting.create({ data: { id: n.id, title: n.title, date: n.date ? new Date(n.date) : null, summary: n.summary.slice(0, 20000), externalEmails: n.emails, ownerCode: me, fetchedAt: new Date(), status: "proposed", accountId: waiting.accountId, contactIds: waiting.contactIds, reason: "note démarrée avec Granola", extra: { url: n.url, names: n.names, proposeIx: waiting.id } } });
    await appendToInteraction(me, n.id, waiting.id);
    return "attached";
  }
  const internal = new Set([ALLOWED_DOMAIN, ...(await db.user.findMany({ select: { email: true } })).map((x) => (x.email ?? "").split("@")[1]).filter(Boolean)]);
  const ext = n.emails.filter((e) => !internal.has(e.split("@")[1]));
  const base = { title: n.title, date: n.date ? new Date(n.date) : null, summary: n.summary.slice(0, 20000), externalEmails: ext, ownerCode: me, fetchedAt: new Date(), extra: { url: n.url, names: n.names } };
  if (!ext.length) { await db.granolaMeeting.create({ data: { id: n.id, ...base, status: "skipped", reason: "réunion interne (aucun participant externe)", processedAt: new Date() } }); return "skipped"; }
  const cts = await db.contact.findMany({ where: { deletedAt: null, email: { in: ext, mode: "insensitive" } }, select: { id: true, accountId: true, email: true } });
  let accountId: string | null = null; const candidates = new Set<string>();
  if (cts.length) { const cnt = new Map<string, number>(); for (const c of cts) cnt.set(c.accountId, (cnt.get(c.accountId) ?? 0) + 1); accountId = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0][0]; cnt.forEach((_, a) => candidates.add(a)); }
  if (!accountId) {
    const doms = [...new Set(ext.map(emailDomain).filter(Boolean))];
    if (doms.length) { const byDom = await db.contact.findMany({ where: { deletedAt: null, OR: doms.map((d) => ({ email: { endsWith: "@" + d, mode: "insensitive" } })) }, select: { accountId: true } }); const cnt = new Map<string, number>(); for (const c of byDom) cnt.set(c.accountId, (cnt.get(c.accountId) ?? 0) + 1); const best = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0]; if (best && best[1] / Math.max(1, byDom.length) >= 0.7) accountId = best[0]; cnt.forEach((_, a) => candidates.add(a)); }
  }
  if (!accountId) { await db.granolaMeeting.create({ data: { id: n.id, ...base, status: "pending", candidateAccountIds: [...candidates], reason: "client non reconnu" } }); return "pending"; }
  const contactIds = cts.filter((c) => c.accountId === accountId).map((c) => c.id);
  // Note déjà prise ce jour-là sur ce compte : on propose d'y ajouter le résumé plutôt que de créer un doublon.
  const date = n.date ? new Date(n.date) : new Date();
  const sameDay = await db.interaction.findFirst({ where: { deletedAt: null, accountId, date, granolaId: null, source: { not: "granola" } }, orderBy: { createdAt: "desc" }, select: { id: true, title: true, text: true, type: true } });
  if (sameDay) {
    await db.granolaMeeting.create({ data: { id: n.id, ...base, status: "proposed", accountId, contactIds, reason: "note existante le même jour", extra: { ...base.extra, proposeIx: sameDay.id, proposeTitle: (sameDay.title || sameDay.text).slice(0, 120), proposeType: sameDay.type } } });
    return "proposed";
  }
  await createMeeting(me, n, accountId, contactIds);
  return "created";
}

async function awaitingNote(me: string, n: Note): Promise<{ id: string; accountId: string; contactIds: string[] } | null> {
  const db = getDb();
  const d = n.date ? new Date(n.date) : new Date();
  const rows = await db.interaction.findMany({ where: { deletedAt: null, granolaId: null, authorCode: me, date: { gte: new Date(d.getTime() - 86_400_000), lte: new Date(d.getTime() + 86_400_000) } }, include: { participants: { include: { contact: { select: { id: true, email: true } } } } } });
  const cands: (Awaiting & { contactIds: string[] })[] = [];
  for (const r of rows) {
    const w = (r.extra as { granolaAwait?: { by?: string; at?: string } } | null)?.granolaAwait;
    if (!w || (w.by && w.by !== me)) continue;
    cands.push({ id: r.id, accountId: r.accountId, at: w.at ?? "", emails: r.participants.map((p) => p.contact.email).filter(Boolean), contactIds: r.participants.map((p) => p.contact.id) });
  }
  const best = chooseAwaiting(cands, n.emails);
  return best ? cands.find((c) => c.id === best.id)! : null;
}

/** Crée l'interaction RDV (résumé Granola en corps, participants reconnus) et marque la réunion « done ». */
export async function createMeeting(me: string, n: Note, accountId: string, contactIds: string[]): Promise<string> {
  const db = getDb();
  const date = n.date ? new Date(n.date) : new Date();
  if (!contactIds.length && n.emails.length) contactIds = (await db.contact.findMany({ where: { deletedAt: null, accountId, email: { in: n.emails, mode: "insensitive" } }, select: { id: true } })).map((c) => c.id);
  if (!contactIds.length) {
    const words = n.title.toLowerCase();
    const all = await db.contact.findMany({ where: { deletedAt: null, accountId }, select: { id: true, firstName: true, lastName: true } });
    contactIds = all.filter((c) => nameKey(c.firstName, c.lastName) && words.includes(nameKey(c.firstName, c.lastName))).map((c) => c.id);
  }
  const title = (n.title || "Réunion Granola").slice(0, 300);
  const id = uid("x-");
  await db.$transaction(async (tx) => {
    const ix = await tx.interaction.create({ data: { id, accountId, date, type: "RDV", text: title, title, body: noteBody(n), authorCode: me, source: "granola", granolaId: n.id, participants: { create: contactIds.map((contactId, i) => ({ contactId, isPrimary: i === 0 })) } } });
    await audit(tx, { userCode: me, entity: "interaction", entityId: id, action: "create", after: ix });
    await tx.granolaMeeting.upsert({ where: { id: n.id }, create: { id: n.id, status: "done", accountId, contactIds, title: n.title, date, summary: n.summary.slice(0, 20000), externalEmails: n.emails, ownerCode: me, fetchedAt: new Date(), processedAt: new Date(), extra: { url: n.url, interactionId: id } }, update: { status: "done", accountId, contactIds, processedAt: new Date(), reason: "", extra: { url: n.url, interactionId: id } } });
  });
  return id;
}

/** Ajoute le résumé Granola au corps d'une interaction existante (proposition acceptée) et complète ses participants. */
export async function appendToInteraction(me: string, meetingId: string, interactionId: string): Promise<void> {
  const db = getDb();
  const m = await db.granolaMeeting.findUnique({ where: { id: meetingId } }); if (!m) throw new Error("Réunion introuvable");
  const ix = await db.interaction.findUnique({ where: { id: interactionId }, include: { participants: { select: { contactId: true } } } });
  if (!ix || ix.deletedAt) throw new Error("La note d'origine n'existe plus : crée un RDV séparé.");
  const url = (m.extra as { url?: string }).url ?? "";
  const md = `## Résumé Granola\n\n${m.summary || "_vide_"}${url ? `\n\n[Ouvrir la note dans Granola ↗](${url})` : ""}`;
  const cur = ix.body ?? "";
  const body = (isHtmlNote(cur) ? cur + mdToHtml(md) : cur.trim() ? `${cur.trimEnd()}\n\n${md}` : md).slice(0, 60000);
  const have = new Set(ix.participants.map((p) => p.contactId));
  const add = m.contactIds.filter((c) => !have.has(c));
  await db.$transaction(async (tx) => {
    await tx.interaction.update({ where: { id: ix.id }, data: { body, granolaId: m.id, title: ix.title || m.title.slice(0, 300), editedAt: new Date(), version: { increment: 1 }, participants: add.length ? { create: add.map((contactId) => ({ contactId, isPrimary: !have.size && contactId === add[0] })) } : undefined } });
    await audit(tx, { userCode: me, entity: "interaction", entityId: ix.id, action: "granola-append", before: { body: cur }, after: { granolaId: m.id } });
    await tx.granolaMeeting.update({ where: { id: m.id }, data: { status: "done", processedAt: new Date(), reason: "", extra: { ...(m.extra as object), interactionId: ix.id } } });
  });
}

/** Réunion en attente ou proposée → RDV séparé sur le compte choisi. */
export async function attachMeeting(me: string, meetingId: string, accountId: string): Promise<string> {
  const db = getDb();
  const m = await db.granolaMeeting.findUnique({ where: { id: meetingId } }); if (!m) throw new Error("Réunion introuvable");
  const n: Note = { id: m.id, title: m.title, date: m.date ? m.date.toISOString().slice(0, 10) : "", summary: m.summary, emails: m.externalEmails, names: {}, owner: "", url: (m.extra as { url?: string }).url ?? "" };
  return createMeeting(me, n, accountId, m.accountId === accountId ? m.contactIds : []);
}

/** Propositions en attente sur un compte (bandeau de la fiche compte). */
export type Proposal = { id: string; date: string; title: string; emails: string[]; by: string; ixId: string; ixTitle: string; ixType: string };
export async function proposalsFor(accountId: string): Promise<Proposal[]> {
  const rows = await getDb().granolaMeeting.findMany({ where: { accountId, status: "proposed" }, orderBy: { date: "desc" } });
  return rows.map((m) => { const x = m.extra as { proposeIx?: string; proposeTitle?: string; proposeType?: string }; return { id: m.id, date: m.date?.toISOString().slice(0, 10) ?? "", title: m.title, emails: m.externalEmails, by: m.ownerCode, ixId: x.proposeIx ?? "", ixTitle: x.proposeTitle ?? "", ixType: x.proposeType ?? "" }; });
}
