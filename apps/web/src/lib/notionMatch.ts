import { nameKey } from "@sbcrm/core";

/**
 * Rapprochement automatique d'une note Notion avec le CRM (pur, testé) :
 * date (cache de la fiche compte > propriété date de la page > date dans le titre > création de la page),
 * participants (liens notion_note_links + contacts du compte cités par nom ou email dans le titre / le corps),
 * action (mettre à jour la note qui porte déjà ce lien Notion, fusionner avec le RDV / call du même jour, sinon créer).
 */
export type MatchContact = { id: string; firstName: string; lastName: string; email: string };
export type MatchIx = { id: string; date: string; type: string; notionKey: string; title: string; text: string };
export type MatchInput = {
  pageKey: string; title: string; bodyText: string;
  cacheDate: string; propertyDate: string; titleDate: string; createdDate: string;
  linkedContactIds: string[]; contacts: MatchContact[]; interactions: MatchIx[];
};
export type MatchResult = { date: string; dateSource: "cache" | "property" | "title" | "created" | "none"; contactIds: string[]; action: "create" | "merge" | "update"; targetIxId: string | null; targetTitle: string; confidence: "high" | "medium" | "low" };

const norm = (s: string) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ");
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function matchNotionNote(inp: MatchInput): MatchResult {
  const pick = ([["cache", inp.cacheDate], ["property", inp.propertyDate], ["title", inp.titleDate], ["created", inp.createdDate]] as const).find(([, d]) => ISO.test(d ?? ""));
  const date = pick?.[1] ?? "", dateSource = pick?.[0] ?? "none";
  const hay = " " + norm(inp.title) + " " + norm(inp.bodyText) + " ";
  const ids = new Set(inp.linkedContactIds);
  for (const c of inp.contacts) {
    const k = nameKey(c.firstName, c.lastName);
    if (k && hay.includes(k)) ids.add(c.id);
    else if (c.email && hay.includes(c.email.toLowerCase())) ids.add(c.id);
    else if (k && c.lastName.trim().length >= 4 && new RegExp(`\\b${norm(c.lastName).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(hay) && inp.contacts.filter((o) => norm(o.lastName) === norm(c.lastName)).length === 1) ids.add(c.id);
  }
  const contactIds = inp.contacts.filter((c) => ids.has(c.id)).map((c) => c.id).concat(inp.linkedContactIds.filter((id) => !inp.contacts.some((c) => c.id === id)));
  const same = inp.interactions.find((x) => x.notionKey && x.notionKey === inp.pageKey);
  let action: MatchResult["action"] = "create", target: MatchIx | null = null;
  if (same) { action = "update"; target = same; }
  else if (date) {
    const cands = inp.interactions.filter((x) => x.date === date && !x.notionKey && ["RDV", "Call"].includes(x.type));
    target = cands.find((x) => x.type === "RDV") ?? cands[0] ?? null;
    if (target) action = "merge";
  }
  const trusted = dateSource === "cache" || dateSource === "property" || dateSource === "title";
  const confidence: MatchResult["confidence"] = trusted && contactIds.length ? "high" : trusted || (dateSource === "created" && contactIds.length) ? "medium" : "low";
  return { date, dateSource, contactIds, action, targetIxId: target?.id ?? null, targetTitle: target ? (target.title || target.text || target.type) : "", confidence };
}
