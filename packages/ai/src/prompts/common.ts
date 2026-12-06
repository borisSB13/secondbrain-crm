import { z } from "zod";

/** Persona commune des prompts (reprise de crm.html). */
export const PERSONA_SUMMARY = "Tu es l'assistant commercial de SecondBrain (plateforme d'IA pour les équipes commerciales pharma : préparation de visites, compte-rendus vocaux, next best action, appels d'offres ; intégrée à Veeva et Salesforce).";
export const PERSONA_BRIEF = "Tu es l'assistant commercial de SecondBrain (IA pour les forces de vente pharma : préparation de visites, compte-rendus vocaux, next best action, appels d'offres ; intégrée à Veeva et Salesforce).";
export const PERSONA_EVENT = "Tu es l'assistant commercial de SecondBrain (IA pour les forces de vente pharma : préparation de visites, compte-rendus vocaux (voice assistant), suggestions / next best action, appels d'offres ; intégrée à Veeva et Salesforce).";

export const clip = (t: unknown, n: number): string => { const s = String(t ?? ""); return s.length > n ? s.slice(0, n) + "…" : s; };

/** Ligne d'interaction telle que l'ancienne app la donnait au modèle (`ixLines`). */
export interface IxLine {
  date: string; type: string; outcomeLabel?: string; secondMeetingDate?: string; contactName?: string; byName?: string; text?: string;
}
export function ixLines(list: IxLine[], n: number): string {
  return list.slice(0, n).map((x) => `- ${x.date || "?"} · ${x.type}${x.outcomeLabel ? " (" + x.outcomeLabel + ")" : ""}${x.secondMeetingDate ? " · RDV obtenu ensuite le " + x.secondMeetingDate : ""}${x.contactName ? " · " + x.contactName : ""}${x.byName ? " · par " + x.byName : ""}${x.text ? " : " + clip(x.text, 300) : ""}`).join("\n");
}

/** Texte d'une page / note Notion lue par l'API (titre + texte déjà tronqué). */
export interface NotionText { title: string; text: string }
export const notionBlocks = (list: NotionText[]): string => list.map((p) => `### ${p.title}\n${p.text}`).join("\n\n");

/** Sortie « sections » commune aux synthèses contact / compte et au brief salon. */
export const SectionsSchema = z.object({ sections: z.array(z.object({ title: z.string(), bullets: z.array(z.string()) })) }).describe("sections");
export type Sections = z.infer<typeof SectionsSchema>;
export type Section = { title: string; bullets: string[] };

export const NO_INFO_RE = /(aucune?|pas d[e'’]|non) (information|donnée|renseign|précis)|à préciser|inconnu/i;
export const NO_INFO_STRICT_RE = /(aucune?|pas d[e'’]|non) (information|donnée|renseign)/i;

/** Nettoyage identique à l'ancienne app : titres ≤ 60, puces ≤ 400 et ≤ 5, suppression des « aucune information », sections vides omises. */
export function cleanSections(res: Sections | null | undefined): Section[] {
  return (res?.sections ?? [])
    .filter((s) => s && s.title && Array.isArray(s.bullets) && s.bullets.length && !/^synth/i.test(s.title))
    .map((s) => ({ title: String(s.title).slice(0, 60), bullets: s.bullets.map((b) => String(b).slice(0, 400)).filter((b) => b.trim() && !NO_INFO_RE.test(b)).slice(0, 5) }))
    .filter((s) => s.bullets.length);
}
