import "server-only";
import { createHash } from "node:crypto";
import { getDb } from "@/lib/db";

/**
 * Cache mémoire des index (contacts, comptes) servis aux listes.
 * L'index n'est reconstruit que si la base a changé (journal d'audit, dates de mise à jour, listes d'appels,
 * inscriptions aux évènements) ou au bout de 5 min ; le corps JSON est gardé sérialisé et renvoyé en 304
 * quand le navigateur l'a encore (ETag) ; la compression reste celle du serveur Next. Les valeurs égales aux valeurs par défaut sont omises (`d`), le client
 * les rétablit (voir components/useIndex.ts).
 */
type Entry = { version: string; etag: string; raw: Uint8Array<ArrayBuffer>; at: number };
const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<Entry>>();
let local = 0;
const TTL = 5 * 60_000;

/** À appeler après une écriture qui ne passe pas par le journal d'audit. */
export function touchIndex() { local++; }

async function dbVersion(): Promise<string> {
  const [r] = await getDb().$queryRaw<{ a: bigint | null; c: Date | null; ac: Date | null; i: Date | null; cl: bigint; ce: bigint }[]>`
    SELECT (SELECT max(id) FROM audit_log) AS a, (SELECT max(updated_at) FROM contacts) AS c, (SELECT max(updated_at) FROM accounts) AS ac,
           (SELECT max(updated_at) FROM interactions) AS i, (SELECT count(*) FROM call_list_entries) AS cl, (SELECT count(*) FROM contact_events) AS ce`;
  return [r.a, r.c?.getTime(), r.ac?.getTime(), r.i?.getTime(), r.cl, r.ce, local].join("|");
}

/** Retire des lignes les champs égaux à leur valeur par défaut (une valeur nulle vaut la chaîne vide). */
export function compactRows<T extends Record<string, unknown>>(rows: T[], defaults: Partial<T>): Partial<T>[] {
  const keys = Object.keys(defaults) as (keyof T)[];
  return rows.map((r) => {
    const o: Partial<T> = { ...r };
    for (const k of keys) { const v = o[k], d = defaults[k]; if (v === d || (v == null && d === "") || (Array.isArray(v) && v.length === 0 && Array.isArray(d))) delete o[k]; }
    return o;
  });
}

export async function indexResponse<T extends Record<string, unknown>>(req: Request, key: string, build: () => Promise<T[]>, defaults: Partial<T>): Promise<Response> {
  const version = await dbVersion();
  let e = cache.get(key);
  if (!e || e.version !== version || Date.now() - e.at > TTL) {
    let p = inflight.get(key);
    if (!p) {
      p = (async () => {
        const rows = compactRows(await build(), defaults);
        const raw = new TextEncoder().encode(JSON.stringify({ rows, d: defaults, at: Date.now() })) as Uint8Array<ArrayBuffer>;
        const entry: Entry = { version, etag: `"${createHash("sha1").update(raw).digest("base64url")}"`, raw, at: Date.now() };
        cache.set(key, entry); return entry;
      })().finally(() => inflight.delete(key));
      inflight.set(key, p);
    }
    e = await p;
  }
  const headers: Record<string, string> = { ETag: e.etag, "Cache-Control": "private, no-cache" };
  if (req.headers.get("if-none-match") === e.etag) return new Response(null, { status: 304, headers });
  return new Response(e.raw, { headers: { ...headers, "Content-Type": "application/json; charset=utf-8" } });
}
