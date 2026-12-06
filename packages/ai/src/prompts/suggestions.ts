import { z } from "zod";
import { clip, notionBlocks, type NotionText } from "./common";

/** Champs compte suggérés par l'IA (`SUG_F`). */
export const SUG_FIELDS = { sa: "Reps / forces de vente", crm: "CRM", nba: "NBA", rfp: "Tender (RFP)", vr: "Visit reports / voice assistant", mk: "Marketing" } as const;
export type SugField = keyof typeof SUG_FIELDS;
export const SUG_FIELD_KEYS = Object.keys(SUG_FIELDS) as SugField[];

/** Entrées des suggestions de champs (usage n° 5, extraction stricte). */
export interface SuggestionsInput {
  account: { name: string; current: Record<SugField, string>; notes: string };
  /** Valeurs déjà utilisées dans le CRM par champ (hors sa), les plus fréquentes d'abord. */
  knownValues: Partial<Record<SugField, string[]>>;
  contactNotes: { name: string; title: string; notes: string }[];
  interactions: { date: string; type: string; contactName?: string; text: string }[];
  pages: NotionText[];
  notes: NotionText[];
}

export const SUGGESTIONS_LIMITS = { pages: 2, charsPerPage: 5000, notes: 15, charsPerNote: 2500, interactions: 80, contacts: 60 } as const;

export function suggestionsPrompt(i: SuggestionsInput): { system: string; prompt: string } {
  const a = i.account;
  const known = SUG_FIELD_KEYS.filter((f) => f !== "sa").map((f) => `${SUG_FIELDS[f]} (champ ${f}) : valeurs déjà utilisées dans le CRM → ${(i.knownValues[f] ?? []).slice(0, 25).join(", ") || "aucune"}`).join("\n");
  const prompt = `Extrais UNIQUEMENT les informations explicitement écrites dans les sources ci-dessous (pas de connaissance générale, pas de déduction) sur :
- sa : nombre de délégués / reps / forces de vente (un nombre, ou une fourchette courte ; précise le périmètre si indiqué, ex. "1200 (France)")
- crm : outil CRM utilisé par les forces de vente (Veeva, Salesforce, IQVIA OCE…)
- nba : solution de Next Best Action / recommandation utilisée ou en cours de choix
- rfp : solution ou statut des appels d'offres (tender)
- vr : solution de visit reports / compte-rendus de visite / voice assistant
- mk : solution marketing / omnicanal
Réutilise de préférence l'orthographe d'une valeur déjà utilisée quand c'est la même solution :
${known}

Valeurs actuelles du compte ${a.name} : ${SUG_FIELD_KEYS.map((f) => `${f}=${a.current[f] || "(vide)"}`).join(" · ")}

SOURCES
Notes compte : ${clip(a.notes, 1500) || "aucune"}
Notes des contacts :\n${i.contactNotes.slice(0, SUGGESTIONS_LIMITS.contacts).map((c) => `- ${c.name} (${c.title || "?"}) : ${clip(c.notes, 400)}`).join("\n") || "aucune"}
Interactions :\n${i.interactions.slice(0, SUGGESTIONS_LIMITS.interactions).map((x) => `- [${x.date || "?"} · ${x.type}${x.contactName ? " · " + x.contactName : ""}] ${clip(x.text, 400)}`).join("\n") || "aucune"}
Fiche(s) Notion du compte :\n${notionBlocks(i.pages) || "aucune"}
Notes Notion :\n${notionBlocks(i.notes) || "aucune"}

Réponds UNIQUEMENT en JSON : {"suggestions":[{"field":"crm","value":"Veeva","evidence":"citation courte (max 160 caractères) de la source","source":"ex : Note Notion « Catch up Yann » ou Interaction Call 12/03 · Yann Peoc'h"}]}.
Une seule suggestion par champ (la plus récente/fiable). N'inclus pas un champ si la source ne le dit pas clairement ou si la valeur est identique à la valeur actuelle. Liste vide si rien.`;
  return { system: "Tu analyses les notes commerciales d'un compte pharma prospect pour SecondBrain.", prompt };
}

export const suggestionsSchema = z.object({ suggestions: z.array(z.object({ field: z.string(), value: z.string(), evidence: z.string(), source: z.string() })) }).describe("suggestions");
export type SuggestionsResult = z.infer<typeof suggestionsSchema>;
export type SuggestionItem = { f: SugField; v: string; ev: string; src: string };

/** Filtrage et troncature identiques à l'ancienne app. */
export function suggestionsClean(r: SuggestionsResult): SuggestionItem[] {
  return (r?.suggestions ?? [])
    .filter((s) => s && (s.field in SUG_FIELDS) && s.value && String(s.value).trim())
    .map((s) => ({ f: s.field as SugField, v: String(s.value).trim().slice(0, 80), ev: String(s.evidence ?? "").slice(0, 220), src: String(s.source ?? "").slice(0, 120) }));
}

const normKey = (s: string) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
export const sugKey = (f: string, v: string) => f + "|" + normKey(v);

/** Suggestions encore à valider : différentes de la valeur actuelle et non rejetées (`sugPending`). */
export function pendingSuggestions(items: SuggestionItem[], current: Record<string, string>, dismissed: string[]): SuggestionItem[] {
  const x = new Set(dismissed);
  return items.filter((it) => (it.f in SUG_FIELDS) && it.v && normKey(current[it.f] ?? "") !== normKey(it.v) && !x.has(sugKey(it.f, it.v)));
}
