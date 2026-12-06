import { PERSONA_SUMMARY, SectionsSchema, cleanSections, clip, ixLines, notionBlocks, type IxLine, type NotionText, type Section } from "./common";

/** Entrées de la synthèse contact (usage n° 1, `aisGenerate('c', id)`). */
export interface ContactSummaryInput {
  contact: { name: string; title: string; statusLabel: string; categoryLabel: string; channelLabel: string; eventLabels: string[]; country: string; notes: string };
  account: { name: string; industry: string; crm: string } | null;
  /** Rencontres sur évènements : date ISO, libellé du résultat, note. */
  encounters: { date: string; outcomeLabel: string; note: string }[];
  interactions: IxLine[];
  notionNotes: NotionText[];
}

export const CONTACT_SUMMARY_LIMITS = { notes: 8, charsPerNote: 3500, interactions: 40 } as const;

export function contactSummaryPrompt(i: ContactSummaryInput): { system: string; prompt: string } {
  const c = i.contact, a = i.account;
  const evm = i.encounters.map((v) => `${v.date} · ${v.outcomeLabel || "rencontre"}${v.note ? " : " + v.note : ""}`);
  const prompt = `Rédige en français une synthèse business de ce contact pour le commercial SecondBrain qui va l'appeler. Sois factuel et concis, n'invente rien : si une information manque, ne la mentionne pas.

CONTACT : ${c.name} · ${c.title || "poste inconnu"} · ${a ? a.name : ""} (${a ? a.industry || "" : ""}, CRM ${a ? a.crm || "?" : "?"})
Statut : ${c.statusLabel} · Catégorie : ${c.categoryLabel || "?"} · Canal d'approche : ${c.channelLabel || "?"} · Événements : ${c.eventLabels.join(", ") || "aucun"} · Pays : ${c.country || "?"}
Notes du CRM : ${clip(c.notes, 1500) || "aucune"}
Rencontres sur événements :\n${evm.join("\n") || "aucune"}
Historique des interactions (du plus récent au plus ancien) :\n${ixLines(i.interactions, CONTACT_SUMMARY_LIMITS.interactions) || "aucune"}
Notes Notion rattachées à ce contact :\n${notionBlocks(i.notionNotes) || "aucune"}

Réponds UNIQUEMENT en JSON, sans texte autour : {"sections":[{"title":"Rôle & périmètre","bullets":["..."]},{"title":"Sujets en cours","bullets":["..."]},{"title":"Ce qui l'intéresse","bullets":["..."]},{"title":"Dernier échange","bullets":["..."]}]}.
- Rôle & périmètre : sa fonction, son équipe, les produits, pays ou forces de vente qu'il couvre.
- Sujets en cours : projets, discussions, démos ou pilotes en cours.
- Ce qui l'intéresse : besoins exprimés, cas d'usage ou fonctionnalités qui l'intéressent.
- Dernier échange : date, canal et teneur.
1 à 3 puces courtes par section. Dis uniquement ce que tu sais : n'écris JAMAIS de puce du type « aucune information », « non renseigné » ou « à préciser » ; si tu n'as rien sur une section, omets-la entièrement. Ne parle pas de risques, ne propose pas de prochaine étape.`;
  return { system: PERSONA_SUMMARY, prompt };
}

export const contactSummarySchema = SectionsSchema;
export const contactSummaryClean = (r: { sections: Section[] }): Section[] => cleanSections(r);
