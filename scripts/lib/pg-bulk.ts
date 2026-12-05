import type { PoolClient } from "pg";

export type Row = Record<string, unknown>;

/** Valeur JSON à sérialiser explicitement (colonne jsonb). */
export class JsonValue { constructor(public readonly value: unknown) {} }
export const json = (v: unknown) => new JsonValue(v);

/**
 * INSERT multi-lignes avec ON CONFLICT DO UPDATE (upsert idempotent), par paquets.
 * Toutes les lignes doivent avoir les mêmes colonnes (celles de la première ligne).
 */
export async function upsertRows(
  client: PoolClient,
  table: string,
  rows: Row[],
  conflictCols: string[],
  opts: { chunk?: number; noUpdate?: string[] } = {},
): Promise<number> {
  if (!rows.length) return 0;
  // Postgres refuse deux lignes en conflit dans un même INSERT : on déduplique sur la clé (la dernière gagne).
  const byKey = new Map<string, Row>();
  for (const r of rows) byKey.set(conflictCols.map((c) => String(r[c])).join("\u0000"), r);
  rows = [...byKey.values()];
  const cols = Object.keys(rows[0]);
  const chunk = opts.chunk ?? 500;
  const updateCols = cols.filter((c) => !conflictCols.includes(c) && !(opts.noUpdate ?? []).includes(c));
  const setClause = updateCols.length ? updateCols.map((c) => `"${c}" = EXCLUDED."${c}"`).join(", ") : null;
  let total = 0;
  for (let i = 0; i < rows.length; i += chunk) {
    const slice = rows.slice(i, i + chunk);
    const params: unknown[] = [];
    const tuples = slice.map((r) => {
      const ph = cols.map((c) => {
        const v = r[c];
        if (v instanceof JsonValue) { params.push(JSON.stringify(v.value ?? null)); return `$${params.length}::jsonb`; }
        params.push(v === undefined ? null : v);
        return `$${params.length}`;
      });
      return `(${ph.join(", ")})`;
    });
    const sql = `INSERT INTO "${table}" (${cols.map((c) => `"${c}"`).join(", ")}) VALUES ${tuples.join(", ")}
      ON CONFLICT (${conflictCols.map((c) => `"${c}"`).join(", ")}) ${setClause ? `DO UPDATE SET ${setClause}` : "DO NOTHING"}`;
    const res = await client.query(sql, params);
    total += res.rowCount ?? 0;
  }
  return total;
}

export async function count(client: PoolClient, table: string, where = ""): Promise<number> {
  const res = await client.query(`SELECT count(*)::int AS n FROM "${table}" ${where ? "WHERE " + where : ""}`);
  return res.rows[0].n as number;
}
