/**
 * Compatibilité avec l'ancienne app (crm.html).
 * evKey : hash djb2 d'un identifiant d'évènement, encodé en base 36 et préfixé par « e ».
 * C'est la clé utilisée dans contacts.evm / contacts.evf / accounts.evs de l'export.
 */
export function evKey(id: string): string {
  let h = 5381;
  for (const ch of String(id)) h = ((h << 5) + h + ch.charCodeAt(0)) >>> 0;
  return "e" + h.toString(36);
}

export type AliasMap = Record<string, Record<string, string>>;

/**
 * Résout un alias en suivant les chaînes (A→B→C) avec garde-fou.
 * Retourne la valeur finale ; "" signifie « valeur retirée ».
 */
export function resolveAlias(aliases: AliasMap | undefined, kind: string, value: string): string {
  const map = aliases?.[kind];
  if (!map) return value;
  let v = value;
  let guard = 0;
  while (Object.prototype.hasOwnProperty.call(map, v) && guard++ < 10) {
    const next = map[v];
    if (next === v) break;
    v = next;
    if (v === "") break;
  }
  return v;
}

/** Date AAAA-MM-JJ existant réellement dans le calendrier, sinon null. */
export function isoDateOrNull(s: unknown): string | null {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return s;
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * Date AAAA-MM-JJ « réparée » : un jour au-delà de la fin du mois (ex. 2025-09-31) est ramené
 * au dernier jour du mois. Retourne {date, fixed} ; date null si le format est inexploitable.
 */
export function coerceIsoDate(s: unknown): { date: string | null; fixed: boolean } {
  const ok = isoDateOrNull(s);
  if (ok) return { date: ok, fixed: false };
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return { date: null, fixed: false };
  const [y, m, d] = s.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1) return { date: null, fixed: false };
  const last = daysInMonth(y, m);
  return { date: `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}`, fixed: true };
}

/** Millisecondes epoch → Date, sinon null. */
export function msToDate(ms: unknown): Date | null {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return null;
  return new Date(ms);
}

export function toBool(v: unknown): boolean {
  return v === 1 || v === true || v === "1";
}

export function toIntOrNull(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === "string" && /^\s*\d+\s*$/.test(v)) return parseInt(v, 10);
  return null;
}
