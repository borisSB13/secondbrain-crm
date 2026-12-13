import { z } from "zod";
import { clip } from "./common";

/** Classification à l'import (usage « fast ») : catégorie de poste selon l'intitulé, région selon le pays. */
export const classifySchema = z.object({ items: z.array(z.object({ i: z.number(), v: z.string() })) }).describe("classification");
export type ClassifyResult = z.infer<typeof classifySchema>;

export const CLASSIFY_BATCH = 80;

export function classifyTitlesPrompt(titles: string[], categories: { value: string; label: string; hint?: string }[]): { system: string; prompt: string } {
  const cats = categories.map((c) => `- ${c.value}${c.label && c.label !== c.value ? ` (${c.label})` : ""}${c.hint ? ` : ${c.hint}` : ""}`).join("\n");
  const prompt = `Classe chaque intitulé de poste dans UNE catégorie de la liste (valeur exacte avant la parenthèse). Contexte : prospection B2B de laboratoires pharmaceutiques et sociétés de santé ; les intitulés peuvent être en français, anglais, allemand…

CATÉGORIES
${cats}

Règles : « VP » = vice-présidents / directeurs commerciaux ou country managers ; « CEO » = direction générale (CEO, DG, président, COO, CFO, general manager) ; « Sales ops » = commercial excellence, sales effectiveness, SFE, CRM / Veeva / Salesforce owner, business operations ; « Digital » = digital, omnichannel, data, innovation, customer engagement ; « IT » = informatique, systèmes d'information, architecte ; « Medical » = médical, affaires médicales, MSL, R&D, réglementaire, accès au marché ; « CMO » = marketing, brand, product manager, communication ; « Tender » = appels d'offres, achats, procurement, pricing ; « Enablement » = formation, training, learning ; « SDR » = business development, lead generation, inside sales ; « Divers » si rien ne convient (RH, finance, juridique, assistant…). Ne réponds rien pour un intitulé vide ou incompréhensible.

INTITULÉS
${titles.map((t, i) => `${i}\t${clip(t, 120)}`).join("\n")}

Réponds UNIQUEMENT en JSON : {"items":[{"i":0,"v":"Sales ops"}]}`;
  return { system: "Tu classes des intitulés de poste pour le CRM de SecondBrain (IA pour les forces de vente pharma).", prompt };
}

export function classifyCountriesPrompt(countries: string[], regions: readonly string[]): { system: string; prompt: string } {
  const prompt = `Donne la région commerciale de chaque pays ou lieu (ville, région, pays, code ISO, en toute langue) parmi : ${regions.join(", ")}.
Définitions : NORAM = États-Unis et Canada ; LATAM = Mexique, Amérique centrale et du Sud, Caraïbes ; JAPAC = Japon, Chine, Inde, Asie du Sud-Est, Océanie ; Europe = Europe entière, Moyen-Orient et Afrique. Ne réponds rien pour un lieu vide ou impossible à situer.

LIEUX
${countries.map((c, i) => `${i}\t${clip(c, 80)}`).join("\n")}

Réponds UNIQUEMENT en JSON : {"items":[{"i":0,"v":"Europe"}]}`;
  return { system: "Tu situes des lieux dans les régions commerciales de SecondBrain.", prompt };
}

/** Normalise une réponse : ne garde que les indices valides et les valeurs de la liste (comparaison sans casse ni accents, valeur ou libellé). */
export function classifyClean(r: ClassifyResult | null | undefined, n: number, allowed: { value: string; label?: string }[]): Map<number, string> {
  const k = (s: string) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const idx = new Map<string, string>(); for (const a of allowed) { idx.set(k(a.value), a.value); if (a.label) idx.set(k(a.label), a.value); }
  const out = new Map<number, string>();
  for (const it of r?.items ?? []) { if (!Number.isInteger(it.i) || it.i < 0 || it.i >= n) continue; const v = idx.get(k(it.v)); if (v) out.set(it.i, v); }
  return out;
}
