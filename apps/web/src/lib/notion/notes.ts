import "server-only";
import { getDb } from "@/lib/db";
import { accKey, notionPageKey } from "@sbcrm/core";
import { notionReadAvailable, pageIdOf, titleOf } from "./pages";
import { chooseNotesDb, mdToBlocks, type NotionDb, type NotionInventory, type NotionNoteRow } from "./notesPure";

/**
 * Notion côté serveur (intégration Granola → Notion → CRM, spec §2 et §5) : liaison automatique compte ↔ page
 * Companies, inventaire d'un compte (bases inline, sous-pages, lignes des bases de notes) mis en cache 24 h sur le
 * compte (`notionNotesCache = {at, n, nl, d}`), création d'une note comme ligne de la base de notes du compte.
 * API REST Notion 2022-06-28 : une base inline = `child_database` ; parent de la note = `database_id`.
 */
const API = "https://api.notion.com/v1";
const VERSION = "2022-06-28";
export const NT_TTL_MS = 24 * 3600_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let lastCall = 0;

export class NotionNoteError extends Error { constructor(public code: "nolink" | "nodb" | "api" | "config", msg: string) { super(msg); } }

/** Appel Notion (GET / POST / PATCH), espacé de 340 ms (limite ~3 req/s), une reprise sur 429. */
export async function notionCall<T = Record<string, unknown>>(path: string, method: "GET" | "POST" | "PATCH" = "GET", body?: unknown, retry = true): Promise<T> {
  if (!notionReadAvailable()) throw new NotionNoteError("config", "Notion non configuré (NOTION_TOKEN)");
  const wait = lastCall + 340 - Date.now(); if (wait > 0) await sleep(wait); lastCall = Date.now();
  let r: Response;
  try { r = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${process.env.NOTION_TOKEN!.trim()}`, "Notion-Version": VERSION, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined, cache: "no-store", signal: AbortSignal.timeout(25_000) }); }
  catch { throw new NotionNoteError("api", "Notion injoignable (délai dépassé)"); }
  if (r.status === 429 && retry) { const ra = Number(r.headers.get("retry-after") ?? 3); await sleep(Math.min(30, ra || 3) * 1000); return notionCall<T>(path, method, body, false); }
  if (!r.ok) { const txt = await r.text().catch(() => ""); let msg = ""; try { msg = String((JSON.parse(txt) as { message?: string }).message ?? ""); } catch { msg = txt; } throw new NotionNoteError("api", `Notion HTTP ${r.status}${msg ? " : " + msg.slice(0, 200) : ""}`); }
  return (await r.json()) as T;
}

type Props = Record<string, { type?: string; name?: string; id?: string }>;
type PageObj = { id: string; url?: string; properties?: Record<string, { type?: string; title?: { plain_text?: string }[]; rich_text?: { plain_text?: string }[]; date?: { start?: string } | null }> };
const dashed = (id: string) => pageIdOf(id) || id;
export const pageUrlOf = (id: string): string => `https://www.notion.so/${id.replace(/-/g, "")}`;

async function constants(): Promise<{ companies: string; pipeKey: string }> {
  const row = await getDb().appSetting.findUnique({ where: { key: "constants" } });
  const c = (row?.value ?? {}) as { notionCompaniesDataSource?: string; notionPipeDataSource?: string };
  return { companies: pageIdOf(String(c.notionCompaniesDataSource ?? "").replace("collection://", "")), pipeKey: notionPageKey(String(c.notionPipeDataSource ?? "").replace("collection://", "").replace(/-/g, "")) };
}

/** Schéma d'une base : nom de la propriété titre et de la première propriété date. */
export async function dbSchema(dbId: string): Promise<{ titleProp: string; dateProp: string }> {
  const d = await notionCall<{ properties?: Props }>(`/databases/${dashed(dbId)}`);
  const props = Object.entries(d.properties ?? {});
  const t = props.find(([, p]) => p.type === "title")?.[0] ?? "Name";
  const dt = props.find(([, p]) => p.type === "date")?.[0] ?? "";
  return { titleProp: t, dateProp: dt };
}

/** §2.1 : liaison automatique du compte à sa page de la base Companies (titre normalisé identique) ; `notionNone` si rien. */
export async function notionAutoLink(accountId: string): Promise<{ u: string; t: string }[]> {
  const db = getDb(); const a = await db.account.findUnique({ where: { id: accountId }, select: { name: true, notionPages: true, notionNone: true } });
  if (!a) return [];
  const pages = asPages(a.notionPages);
  if (pages.length || a.notionNone) return pages;
  const { companies } = await constants();
  let hits: { u: string; t: string }[] = [];
  try {
    const k = accKey(a.name);
    if (companies) {
      const { titleProp } = await dbSchema(companies);
      const q = await notionCall<{ results?: PageObj[] }>(`/databases/${companies}/query`, "POST", { filter: { property: titleProp, title: { contains: a.name.split(/\s+/)[0] } }, page_size: 25 });
      hits = (q.results ?? []).map((p) => ({ u: (p.url ?? pageUrlOf(p.id)).split("?")[0], t: titleOf(p as Record<string, unknown>) })).filter((p) => accKey(p.t) === k);
    } else {
      const q = await notionCall<{ results?: PageObj[] }>(`/search`, "POST", { query: a.name, filter: { property: "object", value: "page" }, page_size: 25 });
      hits = (q.results ?? []).map((p) => ({ u: (p.url ?? pageUrlOf(p.id)).split("?")[0], t: titleOf(p as Record<string, unknown>) })).filter((p) => accKey(p.t) === k);
    }
  } catch { return []; }
  await db.account.update({ where: { id: accountId }, data: hits.length ? { notionPages: hits.map((h) => ({ title: h.t, url: h.u })), notionNone: false } : { notionNone: true } });
  return hits;
}

/** `notionPages` est stocké en `{title, url}` (import et fiche compte) ; l'ancien format `{u, t}` est accepté. */
type RawPage = { url?: string; title?: string; u?: string; t?: string };
const asPages = (v: unknown): { u: string; t: string }[] => (Array.isArray(v) ? (v as RawPage[]).map((p) => ({ u: String(p.url ?? p.u ?? ""), t: String(p.title ?? p.t ?? "") })).filter((p) => p.u) : []);
type Cache = { at?: number; n?: { u: string; t: string; d: string; db?: string }[]; nl?: boolean; d?: NotionDb[] } | null;
/**
 * §2.2 : inventaire Notion d'un compte. Lecture Notion si `force`, si le cache a plus de 24 h ou s'il ne contient pas la
 * liste des bases (cache ancien) ; sinon le cache. `fresh` indique une relecture effective.
 */
export async function notionInventory(accountId: string, force = false): Promise<NotionInventory> {
  const db = getDb();
  const a = await db.account.findUnique({ where: { id: accountId }, select: { name: true, notionPages: true, notionNone: true, notionNotesCache: true } });
  if (!a) throw new NotionNoteError("config", "Compte introuvable");
  const cache = a.notionNotesCache as Cache;
  let pages = asPages(a.notionPages);
  if (!force && cache?.at && Date.now() - cache.at < NT_TTL_MS && Array.isArray(cache.d)) {
    return { pages, databases: cache.d, notes: (cache.n ?? []).map((x) => ({ url: x.u, title: x.t, date: x.d, db: x.db })), nolink: !!cache.nl, at: cache.at, fresh: false };
  }
  if (!pages.length && !a.notionNone) pages = await notionAutoLink(accountId);
  const { pipeKey } = await constants();
  const databases: NotionDb[] = []; const notes: NotionNoteRow[] = [];
  for (const p of pages) {
    const pid = pageIdOf(p.u); if (!pid) continue;
    let cursor: string | undefined;
    do {
      const r = await notionCall<{ results?: Record<string, unknown>[]; has_more?: boolean; next_cursor?: string }>(`/blocks/${pid}/children?page_size=100${cursor ? "&start_cursor=" + cursor : ""}`);
      for (const b of r.results ?? []) {
        if (b.type === "child_database") databases.push({ id: String(b.id), title: String((b.child_database as { title?: string })?.title ?? ""), pageUrl: p.u });
        else if (b.type === "child_page") notes.push({ url: pageUrlOf(String(b.id)), title: String((b.child_page as { title?: string })?.title ?? "") || "Sans titre", date: "" });
      }
      cursor = r.has_more ? r.next_cursor : undefined;
    } while (cursor);
  }
  for (const d of databases) {
    if (/\bpipe\b/i.test(d.title) || (pipeKey && notionPageKey(d.id.replace(/-/g, "")) === pipeKey)) continue;
    try {
      const { titleProp, dateProp } = await dbSchema(d.id);
      const body: Record<string, unknown> = { page_size: 100 }; if (dateProp) body.sorts = [{ property: dateProp, direction: "descending" }];
      const q = await notionCall<{ results?: PageObj[] }>(`/databases/${dashed(d.id)}/query`, "POST", body);
      for (const row of q.results ?? []) {
        const props = row.properties ?? {};
        let title = (props[titleProp]?.title ?? []).map((t) => t.plain_text ?? "").join("").trim();
        if (!title) for (const p of Object.values(props)) { if (p.type === "rich_text" && p.rich_text?.length) { title = p.rich_text.map((t) => t.plain_text ?? "").join("").trim(); break; } }
        let date = ""; for (const p of Object.values(props)) if (p.type === "date" && p.date?.start) { date = p.date.start.slice(0, 10); break; }
        notes.push({ url: (row.url ?? pageUrlOf(row.id)).split("?")[0], title: title || "Sans titre", date, db: d.title });
      }
    } catch (e) { if (e instanceof NotionNoteError && e.code === "config") throw e; /* base illisible : ignorée */ }
  }
  const seen = new Set<string>();
  const uniq = notes.filter((n) => { const k = notionPageKey(n.url); if (!k || seen.has(k)) return false; seen.add(k); return true; }).sort((x, y) => y.date.localeCompare(x.date));
  const at = Date.now();
  await db.account.update({ where: { id: accountId }, data: { notionNotesCache: { at, n: uniq.slice(0, 150).map((x) => ({ u: x.url, t: x.title.slice(0, 140), d: x.date, db: x.db ?? "" })), nl: !pages.length, d: databases } } });
  return { pages, databases, notes: uniq, nolink: !pages.length, at, fresh: true };
}

export type NoteCreateInput = { accountId: string; accountName: string; title: string; date: string; markdown: string; /** création manuelle : sous-page de la page du compte s'il n'y a aucune base de notes */ allowPageFallback?: boolean };
/**
 * §5 étapes 1 à 6 : inventaire frais, base de notes choisie (jamais Pipe), schéma lu (titre + date), page créée avec pour
 * parent la base de notes. Erreurs typées : nolink, nodb (pas de repli automatique), api.
 */
export async function createAccountNote(inp: NoteCreateInput): Promise<{ url: string; pageKey: string; dbTitle: string; id: string }> {
  if (!notionReadAvailable()) throw new NotionNoteError("config", "Notion non configuré (NOTION_TOKEN) : la note ne peut pas être créée");
  const inv = await notionInventory(inp.accountId, true);
  if (!inv.pages.length) throw new NotionNoteError("nolink", `Pas de page Notion liée au compte ${inp.accountName}`);
  const { pipeKey } = await constants();
  const notesDb = chooseNotesDb(inv.databases, pipeKey);
  if (!notesDb && !inp.allowPageFallback) throw new NotionNoteError("nodb", `Pas de base de notes dans la page Notion de ${inp.accountName} (ajoute une base « Notes » dans la page, puis rattache)`);
  const title = inp.title.trim().slice(0, 180) || "Réunion";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(inp.date) ? inp.date : new Date().toISOString().slice(0, 10);
  const blocks = mdToBlocks(inp.markdown);
  let parent: Record<string, unknown>, properties: Record<string, unknown>;
  if (notesDb) {
    const { titleProp, dateProp } = await dbSchema(notesDb.id);
    parent = { database_id: dashed(notesDb.id) };
    properties = { [titleProp]: { title: [{ type: "text", text: { content: title } }] } };
    if (dateProp) properties[dateProp] = { date: { start: date } };
  } else {
    parent = { page_id: pageIdOf(inv.pages[0].u) };
    properties = { title: { title: [{ type: "text", text: { content: title } }] } };
  }
  const page = await notionCall<{ id: string; url?: string }>(`/pages`, "POST", { parent, properties, children: blocks.slice(0, 100) });
  for (let i = 100; i < blocks.length; i += 100) await notionCall(`/blocks/${page.id}/children`, "PATCH", { children: blocks.slice(i, i + 100) });
  // URL de la page créée (jamais celle d'un parent)
  const parentKeys = new Set([notesDb ? notionPageKey(notesDb.id.replace(/-/g, "")) : "", ...inv.pages.map((p) => notionPageKey(p.u))]);
  const url = (page.url ?? pageUrlOf(page.id)).split("?")[0];
  const key = notionPageKey(url);
  if (!key || parentKeys.has(key)) throw new NotionNoteError("api", "URL de la note créée non récupérée");
  return { url, pageKey: key, dbTitle: notesDb?.title ?? "", id: page.id };
}
