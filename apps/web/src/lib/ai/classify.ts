import "server-only";
import { classifyTitlesPrompt, classifyCountriesPrompt, classifySchema, classifyClean, CLASSIFY_BATCH } from "@sbcrm/ai";
import { REGIONS, regionOf } from "@sbcrm/core";
import { runAi, aiEnabled } from "./index";

const uniq = (xs: string[]) => [...new Set(xs.map((x) => String(x ?? "").trim()).filter(Boolean))];
async function batches<T>(items: string[], f: (chunk: string[]) => Promise<Map<number, T>>): Promise<Map<string, T>> {
  const out = new Map<string, T>();
  for (let o = 0; o < items.length; o += CLASSIFY_BATCH) {
    const chunk = items.slice(o, o + CLASSIFY_BATCH);
    const m = await f(chunk).catch(() => new Map<number, T>());
    for (const [i, v] of m) out.set(chunk[i], v);
  }
  return out;
}

/** Catégorie de poste par intitulé (IA, lots de 80, résultat indexé par intitulé). Vide si l'IA est désactivée. */
export async function classifyTitles(titles: string[], categories: { value: string; label: string }[]): Promise<Record<string, string>> {
  if (!aiEnabled() || !categories.length) return {};
  const m = await batches(uniq(titles), async (chunk) => {
    const { system, prompt } = classifyTitlesPrompt(chunk, categories);
    const r = await runAi({ feature: "import_categories", system, prompt, schema: classifySchema, tier: "fast", maxTokens: 4000 });
    return classifyClean(r.data, chunk.length, categories);
  });
  return Object.fromEntries(m);
}

/** Région par pays : table des pays connus d'abord (`regionOf`), IA seulement pour les lieux non reconnus. */
export async function classifyCountries(countries: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {}; const ask: string[] = [];
  for (const c of uniq(countries)) { const r = regionOf(c); if (r) out[c] = r; else ask.push(c); }
  if (!ask.length || !aiEnabled()) return out;
  const m = await batches(ask, async (chunk) => {
    const { system, prompt } = classifyCountriesPrompt(chunk, REGIONS);
    const r = await runAi({ feature: "import_regions", system, prompt, schema: classifySchema, tier: "fast", maxTokens: 2000 });
    return classifyClean(r.data, chunk.length, REGIONS.map((v) => ({ value: v })));
  });
  for (const [c, v] of m) out[c] = v;
  return out;
}
