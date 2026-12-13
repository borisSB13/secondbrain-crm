import "server-only";
import { getDb } from "@/lib/db";
import { ALLOWED_DOMAIN } from "@/auth.config";
import { GoogleError, googleAccessToken, googleGet } from "@/lib/google";
import { matchThreads, type GmailEntry, type GmailThread } from "@/lib/gmailMatch";

/**
 * Scan Gmail (brief §7.1) : avec le jeton Google de chaque personne (accès « Gmail (lecture) » accordé à la connexion),
 * on liste les fils récents de sa boîte et on rapproche les adresses des contacts du CRM. Seuls le sujet, la date,
 * le sens et le nombre de messages sont stockés dans contacts.gmail_meta ({"<code>_<threadId>": {by, dir, dt, n, s}}) ;
 * le corps des emails n'est jamais lu. Premier passage : 90 jours ; ensuite depuis le dernier scan (avec 2 jours de marge).
 */
export type GmailReport = { threads: number; matched: number; contacts: number; at: string; error?: string };
type Settings = { last?: Record<string, string>; report?: Record<string, GmailReport> };
const KEY = "gmail", API = "https://gmail.googleapis.com/gmail/v1/users/me";
const FIRST_DAYS = 90, MARGIN_MS = 2 * 86_400_000, MAX_THREADS = 400, CONCURRENCY = 6;
const running = new Set<string>();

export async function gmailSettings(): Promise<Settings> {
  return ((await getDb().appSetting.findUnique({ where: { key: KEY } }))?.value as Settings | null) ?? {};
}
async function saveSettings(patch: (s: Settings) => void): Promise<void> {
  const db = getDb(); const s = await gmailSettings(); patch(s);
  await db.appSetting.upsert({ where: { key: KEY }, create: { key: KEY, value: s }, update: { value: s } });
}

type RawThread = { id: string; messages?: { id: string; internalDate?: string; labelIds?: string[]; payload?: { headers?: { name: string; value: string }[] } }[] };
function toThread(r: RawThread): GmailThread {
  return { id: r.id, messages: (r.messages ?? []).map((m) => {
    const h = (n: string) => m.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? "";
    return { id: m.id, date: Number(m.internalDate ?? 0), from: h("from"), to: h("to"), cc: h("cc"), subject: h("subject"), labels: m.labelIds ?? [] };
  }) };
}

/** Scan de la boîte de `me` ; renvoie le rapport (aussi mémorisé pour l'Admin). */
export async function syncGmail(me: string): Promise<GmailReport> {
  const db = getDb(); const started = new Date();
  const u = await db.user.findUnique({ where: { code: me }, select: { email: true, googleRefreshTokenEnc: true, googleScope: true } });
  const fail = async (error: string): Promise<GmailReport> => { const r = { threads: 0, matched: 0, contacts: 0, at: started.toISOString(), error }; await saveSettings((s) => { s.report = { ...(s.report ?? {}), [me]: r }; }); return r; };
  if (!u?.googleRefreshTokenEnc) return fail("Google non connecté : connecte-toi avec Google depuis Mon profil.");
  if (!u.googleScope.includes("gmail.readonly")) return fail("Accès « Gmail (lecture) » non accordé : déconnecte-toi puis reconnecte-toi avec Google en acceptant Gmail.");
  if (!u.email) return fail("Adresse email de l'utilisateur inconnue.");
  try {
    const token = await googleAccessToken(me, u.googleRefreshTokenEnc);
    const last = (await gmailSettings()).last?.[me];
    const since = last ? new Date(last).getTime() - MARGIN_MS : Date.now() - FIRST_DAYS * 86_400_000;
    const q = encodeURIComponent(`after:${Math.floor(since / 1000)} -is:chat`);
    // 1. Liste des fils récents (ids seulement).
    const ids: string[] = []; let page = "";
    do {
      const r = await googleGet<{ threads?: { id: string }[]; nextPageToken?: string }>(me, token, `${API}/threads?q=${q}&maxResults=100${page ? `&pageToken=${page}` : ""}`);
      for (const t of r.threads ?? []) ids.push(t.id);
      page = r.nextPageToken ?? "";
    } while (page && ids.length < MAX_THREADS);
    // 2. En-têtes de chaque fil (From, To, Cc, Subject), par lots.
    const threads: GmailThread[] = [];
    for (let i = 0; i < ids.length; i += CONCURRENCY) {
      const batch = await Promise.all(ids.slice(i, i + CONCURRENCY).map((id) => googleGet<RawThread>(me, token, `${API}/threads/${id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject`).catch(() => null)));
      for (const t of batch) if (t) threads.push(toThread(t));
    }
    // 3. Rapprochement avec les contacts (adresse exacte, hors domaine interne).
    const internal = new Set([ALLOWED_DOMAIN, ...(await db.user.findMany({ select: { email: true } })).map((x) => (x.email ?? "").split("@")[1]).filter(Boolean)]);
    const contacts = await db.contact.findMany({ where: { deletedAt: null, email: { not: "" } }, select: { id: true, email: true } });
    const byEmail = new Map<string, string>();
    for (const c of contacts) { const e = c.email.trim().toLowerCase(); if (e && !internal.has(e.split("@")[1]) && !byEmail.has(e)) byEmail.set(e, c.id); }
    const matched = matchThreads(threads, u.email, byEmail, me);
    // 4. Fusion dans gmail_meta (clé <code>_<threadId>, les autres clés sont conservées).
    let nThreads = 0;
    for (const [cid, entries] of matched) {
      const c = await db.contact.findUnique({ where: { id: cid }, select: { gmailMeta: true } }); if (!c) continue;
      const meta = { ...((c.gmailMeta as Record<string, GmailEntry> | null) ?? {}) };
      for (const [tid, e] of Object.entries(entries)) { meta[`${me}_${tid}`] = e; nThreads++; }
      await db.contact.update({ where: { id: cid }, data: { gmailMeta: meta } });
    }
    const report: GmailReport = { threads: threads.length, matched: nThreads, contacts: matched.size, at: started.toISOString() };
    await saveSettings((s) => { s.last = { ...(s.last ?? {}), [me]: started.toISOString() }; s.report = { ...(s.report ?? {}), [me]: report }; });
    return report;
  } catch (e) {
    return fail(e instanceof GoogleError ? e.message : e instanceof Error ? e.message : "Erreur Gmail");
  }
}

/** Scan à l'usage : au plus une fois toutes les `minutes` minutes par personne (après la réponse, voir layout.tsx). */
export async function syncGmailIfStale(me: string, minutes = 15): Promise<void> {
  if (running.has(me)) return;
  const db = getDb();
  const u = await db.user.findUnique({ where: { code: me }, select: { googleRefreshTokenEnc: true, googleScope: true } });
  if (!u?.googleRefreshTokenEnc || !u.googleScope.includes("gmail.readonly")) return;
  const s = await gmailSettings(); const ref = s.last?.[me] ?? s.report?.[me]?.at;
  if (ref && Date.now() - new Date(ref).getTime() < minutes * 60_000) return;
  running.add(me);
  try { await syncGmail(me); } catch { /* rapport mémorisé */ } finally { running.delete(me); }
}
