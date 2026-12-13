import "server-only";
import { getDb } from "@/lib/db";
import { audit } from "@/lib/audit";
import { decryptSecret } from "@/lib/crypto";
import { emailDomain, nameKey } from "@sbcrm/core";

/**
 * Granola (brief §7.3) : lecture des nouvelles réunions via l'API publique (clé personnelle `grn_…` de chaque
 * utilisateur, stockée chiffrée), reconnaissance du client (email des participants, sinon domaine), puis
 * interaction RDV multi-participants (anti-doublon : interaction manuelle du même jour avec les mêmes participants).
 * La création de la note Notion attend l'accès en écriture Notion : le résumé reste dans l'interaction.
 */
const API = "https://public-api.granola.ai/v1";
const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
type Note = { id: string; title: string; date: string; summary: string; emails: string[] };

const str = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
function pick(o: Record<string, unknown>, ...keys: string[]): unknown { for (const k of keys) if (o[k] != null) return o[k]; return undefined; }
function toNote(raw: Record<string, unknown>): Note {
  const people = (pick(raw, "attendees", "participants", "people") as unknown[]) ?? [];
  const emails = people.map((p) => (typeof p === "string" ? p : str((p as Record<string, unknown>).email))).map((e) => e.toLowerCase().trim()).filter((e) => /@/.test(e));
  const summary = pick(raw, "summary", "summary_markdown", "notes_markdown", "content");
  return { id: str(raw.id), title: str(pick(raw, "title", "name")), date: str(pick(raw, "created_at", "start_time", "date", "meeting_at")).slice(0, 10), summary: typeof summary === "string" ? summary : summary ? JSON.stringify(summary) : "", emails: [...new Set(emails)] };
}

/** Liste des notes récentes (pagination par curseur), puis détail de chacune. */
export async function fetchNotes(key: string, since: Date, max = 30): Promise<Note[]> {
  const out: Note[] = []; let cursor = "";
  for (let page = 0; page < 5 && out.length < max; page++) {
    const u = new URL(`${API}/notes`); u.searchParams.set("created_after", since.toISOString()); if (cursor) u.searchParams.set("cursor", cursor);
    const r = await fetch(u, { headers: { Authorization: `Bearer ${key}` }, cache: "no-store" });
    if (!r.ok) throw new Error(`Granola HTTP ${r.status}${r.status === 401 || r.status === 403 ? " : clé refusée (Mon profil → Granola)" : ""}`);
    const j = (await r.json()) as Record<string, unknown>;
    const list = ((pick(j, "notes", "data", "items", "results") as Record<string, unknown>[]) ?? []);
    for (const n of list) {
      if (out.length >= max) break;
      let full = n;
      try { const d = await fetch(`${API}/notes/${encodeURIComponent(str(n.id))}`, { headers: { Authorization: `Bearer ${key}` }, cache: "no-store" }); if (d.ok) full = { ...n, ...((await d.json()) as Record<string, unknown>) }; } catch { /* détail indisponible : on garde la liste */ }
      out.push(toNote(full)); await new Promise((res) => setTimeout(res, 220));
    }
    cursor = str(pick(j, "next_cursor", "cursor", "next")); if (!cursor) break;
  }
  return out;
}

export type SyncReport = { fetched: number; created: number; attached: number; pending: number; skipped: number; error?: string };

/** Analyse des réunions d'un utilisateur : crée les interactions RDV ou met en file « À rattacher ». */
export async function syncGranola(me: string): Promise<SyncReport> {
  const db = getDb(); const rep: SyncReport = { fetched: 0, created: 0, attached: 0, pending: 0, skipped: 0 };
  const u = await db.user.findUnique({ where: { code: me } });
  if (!u?.granolaApiKeyEnc) return { ...rep, error: "Aucune clé Granola enregistrée dans Mon profil." };
  const key = decryptSecret(u.granolaApiKeyEnc);
  const internal = new Set((await db.user.findMany({ select: { email: true } })).map((x) => (x.email ?? "").split("@")[1]).filter(Boolean));
  const since = new Date(Date.now() - 21 * 86_400_000);
  let notes: Note[];
  try { notes = await fetchNotes(key, since); } catch (e) { return { ...rep, error: (e as Error).message }; }
  rep.fetched = notes.length;
  const known = new Set((await db.granolaMeeting.findMany({ where: { id: { in: notes.map((n) => n.id) } }, select: { id: true } })).map((x) => x.id));
  for (const n of notes) {
    if (!n.id || known.has(n.id)) continue;
    const ext = n.emails.filter((e) => !internal.has(e.split("@")[1]));
    if (!ext.length) { await db.granolaMeeting.create({ data: { id: n.id, status: "skipped", title: n.title, date: n.date ? new Date(n.date) : null, summary: n.summary.slice(0, 20000), externalEmails: ext, reason: "réunion interne", ownerCode: me, fetchedAt: new Date(), processedAt: new Date() } }); rep.skipped++; continue; }
    const cts = await db.contact.findMany({ where: { deletedAt: null, email: { in: ext, mode: "insensitive" } }, select: { id: true, accountId: true, email: true } });
    let accountId: string | null = null; const candidates = new Set<string>();
    if (cts.length) { const cnt = new Map<string, number>(); for (const c of cts) cnt.set(c.accountId, (cnt.get(c.accountId) ?? 0) + 1); accountId = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0][0]; cnt.forEach((_, a) => candidates.add(a)); }
    if (!accountId) {
      const doms = [...new Set(ext.map(emailDomain).filter(Boolean))];
      if (doms.length) { const byDom = await db.contact.findMany({ where: { deletedAt: null, OR: doms.map((d) => ({ email: { endsWith: "@" + d, mode: "insensitive" } })) }, select: { accountId: true } }); const cnt = new Map<string, number>(); for (const c of byDom) cnt.set(c.accountId, (cnt.get(c.accountId) ?? 0) + 1); const best = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0]; if (best && best[1] / Math.max(1, byDom.length) >= 0.7) accountId = best[0]; cnt.forEach((_, a) => candidates.add(a)); }
    }
    if (!accountId) { await db.granolaMeeting.create({ data: { id: n.id, status: "pending", title: n.title, date: n.date ? new Date(n.date) : null, summary: n.summary.slice(0, 20000), externalEmails: ext, candidateAccountIds: [...candidates], reason: "client non reconnu", ownerCode: me, fetchedAt: new Date() } }); rep.pending++; continue; }
    const r = await attachMeeting(me, { id: n.id, title: n.title, date: n.date, summary: n.summary, emails: ext, accountId, contactIds: cts.filter((c) => c.accountId === accountId).map((c) => c.id) });
    if (r === "attached") rep.attached++; else rep.created++;
  }
  return rep;
}

/** Crée (ou rattache) l'interaction RDV d'une réunion et marque la réunion « done ». */
export async function attachMeeting(me: string, m: { id: string; title: string; date: string; summary: string; emails: string[]; accountId: string; contactIds: string[] }): Promise<"created" | "attached"> {
  const db = getDb();
  const date = m.date ? new Date(m.date) : new Date();
  let contactIds = m.contactIds;
  if (!contactIds.length && m.emails.length) contactIds = (await db.contact.findMany({ where: { deletedAt: null, accountId: m.accountId, email: { in: m.emails, mode: "insensitive" } }, select: { id: true } })).map((c) => c.id);
  if (!contactIds.length) {
    const words = m.title.toLowerCase();
    const all = await db.contact.findMany({ where: { deletedAt: null, accountId: m.accountId }, select: { id: true, firstName: true, lastName: true } });
    contactIds = all.filter((c) => nameKey(c.firstName, c.lastName) && words.includes(nameKey(c.firstName, c.lastName))).map((c) => c.id);
  }
  const text = `${m.title || "Réunion Granola"}\n\n${m.summary}`.trim().slice(0, 20000);
  let result: "created" | "attached" = "created";
  await db.$transaction(async (tx) => {
    const sameDay = contactIds.length ? await tx.interaction.findMany({ where: { deletedAt: null, accountId: m.accountId, date, source: "manual", granolaId: null }, include: { participants: { select: { contactId: true } } } }) : [];
    const dup = sameDay.find((i) => { const s = new Set(i.participants.map((p) => p.contactId)); return contactIds.length === s.size && contactIds.every((c) => s.has(c)); });
    if (dup) {
      await tx.interaction.update({ where: { id: dup.id }, data: { granolaId: m.id, text: dup.text.trim() ? dup.text : text, title: dup.title || m.title, body: dup.body.trim() ? dup.body : m.summary.slice(0, 60000), editedAt: new Date(), version: { increment: 1 } } });
      await audit(tx, { userCode: me, entity: "interaction", entityId: dup.id, action: "granola-attach", after: { granolaId: m.id } }); result = "attached";
    } else {
      const id = uid("x-");
      const ix = await tx.interaction.create({ data: { id, accountId: m.accountId, date, type: "RDV", text: (m.title || "Réunion Granola").slice(0, 300), title: (m.title || "Réunion Granola").slice(0, 300), body: m.summary.slice(0, 60000), authorCode: me, source: "granola", granolaId: m.id, participants: { create: contactIds.map((contactId, i) => ({ contactId, isPrimary: i === 0 })) } } });
      await audit(tx, { userCode: me, entity: "interaction", entityId: id, action: "create", after: ix });
    }
    await tx.granolaMeeting.upsert({ where: { id: m.id }, create: { id: m.id, status: "done", accountId: m.accountId, contactIds, title: m.title, date, summary: m.summary.slice(0, 20000), externalEmails: m.emails, ownerCode: me, fetchedAt: new Date(), processedAt: new Date() }, update: { status: "done", accountId: m.accountId, contactIds, processedAt: new Date(), reason: "" } });
  });
  return result;
}
