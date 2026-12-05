export type ContactSource = "CRM" | "Notion" | "Gmail";
export interface LastContact { date: string; source: ContactSource | "" }

/**
 * Date du dernier contact = max entre interactions CRM (y compris celles où le contact
 * est participant secondaire), notes Notion rattachées et fils Gmail.
 * Les dates sont en AAAA-MM-JJ, comparables lexicalement.
 */
export function lastContactOf(input: { crm?: string[]; notion?: string[]; gmail?: string[] }): LastContact {
  const candidates: [string, ContactSource][] = [];
  for (const d of input.crm ?? []) if (d) candidates.push([d, "CRM"]);
  for (const d of input.notion ?? []) if (d) candidates.push([d, "Notion"]);
  for (const d of input.gmail ?? []) if (d) candidates.push([d, "Gmail"]);
  if (!candidates.length) return { date: "", source: "" };
  // Tri stable : en cas d'égalité, l'ordre CRM < Notion < Gmail de l'ancienne app donne la dernière source triée.
  candidates.sort((a, b) => a[0].localeCompare(b[0]));
  const [date, source] = candidates[candidates.length - 1];
  return { date, source };
}

/** Dates des fils Gmail d'un contact à partir de gmail_meta. */
export function gmailDates(gmailMeta: unknown): string[] {
  if (!gmailMeta || typeof gmailMeta !== "object") return [];
  return Object.values(gmailMeta as Record<string, { dt?: string } | null>)
    .map((r) => (r && typeof r === "object" && typeof r.dt === "string" ? r.dt : ""))
    .filter(Boolean);
}

/** Nombre de fils Gmail distincts (clé = <code>_<threadId>, dédupliquée sur threadId). */
export function gmailThreadCount(gmailMeta: unknown): number {
  if (!gmailMeta || typeof gmailMeta !== "object") return 0;
  const s = new Set<string>();
  for (const [k, v] of Object.entries(gmailMeta as Record<string, unknown>)) if (v) s.add(k.slice(k.indexOf("_") + 1));
  return s.size;
}
