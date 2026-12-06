import { PERSONA_SUMMARY, SectionsSchema, cleanSections, clip, ixLines, notionBlocks, type IxLine, type NotionText, type Section } from "./common";

/** Champs du compte communs aux prompts compte. */
export interface AccountFields {
  name: string; statusLabel: string; ownerName: string; region: string; country: string; industry: string; employees: string;
  reps: string; crm: string; nba: string; rfp: string; vr: string; mk: string; notes: string;
}

/** Entrées de la synthèse compte (usage n° 2, `aisGenerate('a', id)`). */
export interface AccountSummaryInput {
  account: AccountFields;
  contactsTotal: number;
  /** Contacts engagés : avec interactions ou statut RDV. */
  engaged: { name: string; title: string; statusLabel: string; nIx: number }[];
  interactions: IxLine[];
  pages: NotionText[];
  notes: NotionText[];
}

export const ACCOUNT_SUMMARY_LIMITS = { pages: 2, charsPerPage: 6000, notes: 12, charsPerNote: 2500, interactions: 60, engaged: 40 } as const;

export function accountSummaryPrompt(i: AccountSummaryInput): { system: string; prompt: string } {
  const a = i.account;
  const key = i.engaged.slice(0, ACCOUNT_SUMMARY_LIMITS.engaged).map((c) => `- ${c.name} · ${c.title || "?"} · ${c.statusLabel} · ${c.nIx} interactions`).join("\n");
  const prompt = `Rédige en français une synthèse business de ce compte pour le commercial SecondBrain qui le suit. Base-toi d'abord sur les données ci-dessous (CRM et Notion). Pour l'organisation commerciale et les produits, complète avec tes connaissances générales fiables sur l'entreprise (portefeuille, aires thérapeutiques, structure). Si tu connais un ordre de grandeur du nombre de délégués / forces de vente (France, Europe ou monde), donne-le en précisant « environ » et le périmètre ; le champ « Reps » du CRM, s'il est renseigné, fait foi.

COMPTE : ${a.name} · statut ${a.statusLabel} · owner ${a.ownerName} · ${a.region}${a.country ? " / " + a.country : ""}
Industrie ${a.industry || "?"} · Employés ${a.employees || "?"} · Reps ${a.reps || "?"} · CRM ${a.crm || "?"} · NBA ${a.nba || "?"} · Tender ${a.rfp || "?"} · Visit reports ${a.vr || "?"} · Marketing ${a.mk || "?"}
Notes compte : ${clip(a.notes, 1500) || "aucune"}
${i.contactsTotal} contacts au total. Contacts engagés :\n${key || "aucun"}
Historique des interactions (du plus récent au plus ancien) :\n${ixLines(i.interactions, ACCOUNT_SUMMARY_LIMITS.interactions) || "aucune"}
Fiche(s) Notion du compte :\n${notionBlocks(i.pages) || "aucune"}
Notes Notion du compte :\n${notionBlocks(i.notes) || "aucune"}

Réponds UNIQUEMENT en JSON, sans texte autour : {"sections":[{"title":"Organisation commerciale","bullets":["..."]},{"title":"Produits & aires thérapeutiques","bullets":["..."]},{"title":"Sujets en cours","bullets":["..."]},{"title":"Ce qui les intéresse","bullets":["..."]}]}.
- Organisation commerciale : nombre de délégués / forces de vente et leur périmètre (pays, spécialités, KAM/MSL), structure, outils (CRM, NBA, visit reports, marketing), appels d'offres.
- Produits & aires thérapeutiques : principaux produits ou franchises vendus, aires thérapeutiques prioritaires.
- Sujets en cours : projets, discussions, démos ou pilotes en cours avec SecondBrain ou évoqués dans les notes.
- Ce qui les intéresse : besoins exprimés, cas d'usage ou fonctionnalités qui les intéressent particulièrement.
2 à 4 puces courtes par section. Dis uniquement ce que tu sais : n'écris JAMAIS de puce du type « aucune information », « non renseigné », « pas de donnée » ou « à préciser » ; si tu n'as rien sur une section, omets-la entièrement. Ne parle pas de risques, ne liste pas les interlocuteurs, ne propose pas de prochaine étape.`;
  return { system: PERSONA_SUMMARY, prompt };
}

export const accountSummarySchema = SectionsSchema;
export const accountSummaryClean = (r: { sections: Section[] }): Section[] => cleanSections(r);
