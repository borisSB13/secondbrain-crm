import { z } from "zod";
import { NO_INFO_STRICT_RE, PERSONA_BRIEF, clip, ixLines, notionBlocks, type IxLine, type NotionText } from "./common";

/** Organisation connue autour d'une personne (port de `nnOrgLines`). */
export interface OrgPerson {
  who: string; categoryLabel: string;
  /** Hiérarchie au-dessus, du manager direct vers le haut (≤ 4). */
  chain: string[];
  reports: string[];
  peers: string[];
  /** Autres contacts du même domaine (seulement si ni chaîne ni équipe). */
  sameDomain: string[];
}

export function orgLines(p: OrgPerson): string {
  const out = [`Personne : ${p.who}${p.categoryLabel ? " · catégorie " + p.categoryLabel : ""}`];
  if (p.chain.length) out.push("Hiérarchie au-dessus : " + p.chain.join(" → "));
  if (p.reports.length) out.push("Équipe directe (N-1) : " + p.reports.slice(0, 15).join(" ; "));
  if (p.peers.length) out.push("Pairs (même manager) : " + p.peers.slice(0, 12).join(" ; "));
  if (!p.chain.length && !p.reports.length && p.sameDomain.length) out.push("Autres contacts du même domaine dans le compte (liens hiérarchiques non renseignés) : " + p.sameDomain.slice(0, 12).join(" ; "));
  return out.join("\n");
}

/** Entrées du brief « Contexte » d'une note de RDV (usage n° 4, `nnBrief`). */
export interface NoteContextInput {
  noteType: string; date: string;
  account: { name: string; country: string; industry: string; employees: string; statusLabel: string; crm: string; reps: string; nba: string; vr: string; rfp: string; notes: string };
  interactions: IxLine[];
  pages: NotionText[];
  notes: NotionText[];
  people: OrgPerson[];
}

export const NOTE_CONTEXT_LIMITS = { pages: 1, charsPerPage: 5000, notes: 8, charsPerNote: 2500, interactions: 25 } as const;

export function noteContextPrompt(i: NoteContextInput): { system: string; prompt: string } {
  const a = i.account;
  const prompt = `Prépare la section « Contexte » d'une note de ${i.noteType} avec ${a.name} prévu le ${i.date}. Écris en français, factuel et concis. Appuie-toi d'abord sur les données CRM et Notion. Pour la solution CRM, le nombre de délégués et les aires thérapeutiques / BU, tu peux compléter avec des connaissances publiques fiables sur l'entreprise, en écrivant « environ » pour les chiffres et en précisant le périmètre (France, Europe, monde). N'invente rien.

COMPTE : ${a.name} · ${a.country || ""} · Industrie ${a.industry || "?"} · Employés ${a.employees || "?"} · Statut ${a.statusLabel}
Champs CRM : CRM ${a.crm || "?"} · Reps ${a.reps || "?"} · NBA ${a.nba || "?"} · Visit reports ${a.vr || "?"} · Tender ${a.rfp || "?"}
Notes compte : ${clip(a.notes, 1200) || "aucune"}
Interactions récentes (du plus récent au plus ancien) :\n${ixLines(i.interactions, NOTE_CONTEXT_LIMITS.interactions) || "aucune"}
Fiche Notion du compte :\n${notionBlocks(i.pages) || "aucune"}
Dernières notes Notion du compte :\n${notionBlocks(i.notes) || "aucune"}
Organisation connue dans le CRM :\n${i.people.map(orgLines).join("\n\n") || "aucun participant"}

Réponds UNIQUEMENT en JSON : {"conversations":["..."],"crm":"...","reps":"...","ta":["..."],"org":["..."]}
- conversations : 2 à 5 puces sur les dernières conversations avec le compte (date, avec qui, ce qui a été dit, où on en est), de la plus récente à la plus ancienne.
- crm : la solution CRM en place (et projet de migration ou d'appel d'offres éventuel), une phrase.
- reps : nombre de délégués / forces de vente et périmètre, une phrase.
- ta : 1 à 4 puces sur les aires thérapeutiques et business units principales.
- org : 1 à 4 puces qui résument l'organigramme autour ${i.people.length > 1 ? "des participants" : "de la personne"} (à qui elle reporte, son équipe, ses pairs clés), uniquement à partir de l'organisation connue ci-dessus.
Si tu n'as rien de fiable pour un champ, mets une chaîne vide ou une liste vide. N'écris jamais « aucune information » ou « non renseigné ».`;
  return { system: PERSONA_BRIEF, prompt };
}

export const noteContextSchema = z.object({ conversations: z.array(z.string()), crm: z.string(), reps: z.string(), ta: z.array(z.string()), org: z.array(z.string()) }).describe("note_context");
export type NoteContext = z.infer<typeof noteContextSchema>;

/** Mise en forme Markdown de la section « Contexte » (port de la fin de `nnBrief`). Chaîne vide si rien de fiable. */
export function formatNoteContext(r: NoteContext, opts: { people: string[]; date?: string }): string {
  const arr = (v: string[]) => (v ?? []).map((x) => String(x).trim()).filter((x) => x && !NO_INFO_STRICT_RE.test(x));
  const str = (v: string) => { const s = String(v ?? "").trim(); return NO_INFO_STRICT_RE.test(s) ? "" : s; };
  const L = [`### ✦ Brief IA · ${opts.date ?? new Date().toLocaleDateString("fr-FR")}`];
  const cv = arr(r.conversations); if (cv.length) L.push("**Dernières conversations avec le compte**", ...cv.map((x) => "- " + x), "");
  if (str(r.crm)) L.push("**Solution CRM en place** : " + str(r.crm), "");
  if (str(r.reps)) L.push("**Nombre de délégués** : " + str(r.reps), "");
  const ta = arr(r.ta); if (ta.length) L.push("**Aires thérapeutiques / BU**", ...ta.map((x) => "- " + x));
  const og = arr(r.org); if (og.length) L.push("", `**Organigramme${opts.people.length === 1 ? " de " + opts.people[0] : ""}**`, ...og.map((x) => "- " + x));
  return L.length > 1 ? L.join("\n") : "";
}
