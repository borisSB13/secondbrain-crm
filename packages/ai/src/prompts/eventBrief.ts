import { PERSONA_EVENT, SectionsSchema, cleanSections, clip, ixLines, notionBlocks, type IxLine, type NotionText, type Section } from "./common";
import type { AccountFields } from "./accountSummary";

/** Entrées du brief salon par compte (usage n° 3, `aisGenerate('e', id)` / `evAiBody`). */
export interface EventBriefInput {
  account: AccountFields;
  /** Personnes déjà rencontrées (RDV loggués, notes Notion, statut) avec les raisons. */
  met: { name: string; title: string; why: string[] }[];
  interactions: IxLine[];
  pages: NotionText[];
  notes: NotionText[];
}

export const EVENT_BRIEF_LIMITS = { pages: 2, charsPerPage: 5000, notes: 15, charsPerNote: 2200, interactions: 30, met: 25 } as const;

export function eventBriefPrompt(i: EventBriefInput): { system: string; prompt: string } {
  const a = i.account;
  const met = i.met.slice(0, EVENT_BRIEF_LIMITS.met).map((c) => `- ${c.name} · ${c.title || "?"} · ${c.why.join(", ")}`).join("\n");
  const prompt = `Écris un brief express du compte ${a.name} pour un commercial SecondBrain qui va aborder quelqu'un de ce compte dans les allées d'un salon. Il le lit en 15 secondes sur son téléphone : très court, sharp, phrases nominales, pas de formule creuse.
Appuie-toi d'abord sur les notes Notion (toutes les notes du compte, pas seulement celles d'un contact) et le CRM. Tu peux compléter la taille de la force de vente avec des connaissances publiques fiables, en écrivant « environ ».

COMPTE : ${a.name} · statut ${a.statusLabel} · owner ${a.ownerName} · ${a.country || ""} · Industrie ${a.industry || "?"} · Employés ${a.employees || "?"}
CRM ${a.crm || "?"} · Reps ${a.reps || "?"} · NBA ${a.nba || "?"} · Visit reports ${a.vr || "?"} · Tender ${a.rfp || "?"} · Marketing ${a.mk || "?"}
Notes compte : ${clip(a.notes, 1200) || "aucune"}
Personnes déjà rencontrées :\n${met || "aucune"}
Interactions récentes :\n${ixLines(i.interactions, EVENT_BRIEF_LIMITS.interactions) || "aucune"}
Fiche(s) Notion du compte :\n${notionBlocks(i.pages) || "aucune"}
Notes Notion du compte :\n${notionBlocks(i.notes) || "aucune"}

Réponds UNIQUEMENT en JSON : {"sections":[{"title":"Solution CRM","bullets":["..."]},{"title":"Suggestions / NBA","bullets":["..."]},{"title":"Voice assistant","bullets":["..."]},{"title":"Sales team","bullets":["..."]},{"title":"Avec nous","bullets":["..."]}]}
- Solution CRM : CRM actuel, projet de migration ou d'appel d'offres CRM, irritants.
- Suggestions / NBA : outil ou projet de next best action / suggestions, maturité, intérêt exprimé.
- Voice assistant : compte-rendus vocaux, IA générative pour les délégués, intérêt ou objections.
- Sales team : taille et organisation de la force de vente (pays, BU, KAM/MSL).
- Avec nous : où en est la relation avec SecondBrain (dernier RDV, démo, pilote, prochaine étape évoquée).
1 à 2 puces par section, 15 mots maximum chacune. N'écris jamais « aucune information » ou « non renseigné » : si tu n'as rien de fiable sur une section, omets-la.`;
  return { system: PERSONA_EVENT, prompt };
}

export const eventBriefSchema = SectionsSchema;
export const eventBriefClean = (r: { sections: Section[] }): Section[] => cleanSections(r);
