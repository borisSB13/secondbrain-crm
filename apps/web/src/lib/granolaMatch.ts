/**
 * Reconnaissance du compte client d'une réunion Granola (spec §4), pure et testable :
 * emails externes, index email → contacts et domaine → compte, score par compte, décision.
 */
export const GR_INTERNAL = ["sbrain.io", "secondbrain.ai", "secondbrain.io"];
export const GR_GENERIC = new Set(["gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "hotmail.fr", "live.com", "yahoo.com", "yahoo.fr", "icloud.com", "me.com", "orange.fr", "free.fr", "wanadoo.fr", "sfr.fr", "laposte.net", "protonmail.com", "proton.me"]);
const dom = (e: string): string => e.toLowerCase().split("@")[1] ?? "";
/** Emails internes ou techniques (calendrier, salles, visio, Granola) : exclus de la reconnaissance. */
export function isInternalEmail(e: string, internalDomains: string[] = GR_INTERNAL): boolean {
  const d = dom(e); if (!d) return true;
  return internalDomains.some((x) => d === x || d.endsWith("." + x)) || /(^|\.)calendar\.google\.com$|(^|\.)resource\.|zoom\.us$|teams\.microsoft\.com$|granola\.(ai|so)$/.test(d);
}
export const externalEmails = (emails: string[], internalDomains?: string[]): string[] => [...new Set(emails.map((e) => e.toLowerCase().trim()).filter((e) => /@/.test(e) && !isInternalEmail(e, internalDomains)))];

export type GrIndex = { em: Map<string, { id: string; accountId: string }[]>; domAcc: Map<string, string> };
/** Index depuis les contacts non supprimés : email → contacts ; domaine (non générique) → compte détenant ≥ 70 % des contacts de ce domaine. */
export function buildIndex(contacts: { id: string; email: string; accountId: string | null }[]): GrIndex {
  const em = new Map<string, { id: string; accountId: string }[]>(); const byDom = new Map<string, Map<string, number>>();
  for (const c of contacts) {
    const e = c.email.toLowerCase().trim(); if (!/@/.test(e) || !c.accountId) continue;
    em.set(e, [...(em.get(e) ?? []), { id: c.id, accountId: c.accountId }]);
    const d = dom(e); if (!d || GR_GENERIC.has(d)) continue;
    const m = byDom.get(d) ?? new Map<string, number>(); m.set(c.accountId, (m.get(c.accountId) ?? 0) + 1); byDom.set(d, m);
  }
  const domAcc = new Map<string, string>();
  for (const [d, m] of byDom) { const e = [...m.entries()].sort((a, b) => b[1] - a[1]); const tot = e.reduce((s, x) => s + x[1], 0); if (e[0][1] / tot >= 0.7) domAcc.set(d, e[0][0]); }
  return { em, domAcc };
}
export type GrMatch = { ext: string[]; accountId?: string; contactIds?: string[]; candidates?: string[]; why?: string; internal?: boolean };
/** Score : +10 par email connu (compte du contact), +1 par domaine associé ; égalité des deux premiers → candidats. */
export function matchAccount(ext: string[], idx: GrIndex): GrMatch {
  if (!ext.length) return { ext, internal: true, why: "Réunion interne" };
  const sc = new Map<string, number>(); const cids = new Map<string, Set<string>>();
  for (const e of ext) {
    for (const c of idx.em.get(e) ?? []) { sc.set(c.accountId, (sc.get(c.accountId) ?? 0) + 10); const s = cids.get(c.accountId) ?? new Set<string>(); s.add(c.id); cids.set(c.accountId, s); }
    const a = idx.domAcc.get(dom(e)); if (a) sc.set(a, (sc.get(a) ?? 0) + 1);
  }
  const r = [...sc.entries()].sort((a, b) => b[1] - a[1]);
  if (!r.length) return { ext, why: "Aucun contact ni domaine reconnu" };
  if (r[1] && r[1][1] === r[0][1]) return { ext, candidates: r.slice(0, 3).map((x) => x[0]), why: "Plusieurs comptes possibles" };
  return { ext, accountId: r[0][0], contactIds: [...(cids.get(r[0][0]) ?? [])] };
}
