import type { ZodType } from "zod";
import { AiError } from "./types";

/** Extrait l'objet JSON d'une réponse texte (tolère les ``` et le texte autour). */
export function extractJson(text: string): unknown {
  let t = String(text ?? "").trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  try { return JSON.parse(t); } catch { /* on cherche le premier objet */ }
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) {
    try { return JSON.parse(t.slice(a, b + 1)); } catch { /* invalide */ }
  }
  throw new AiError("La réponse du modèle n'est pas un JSON valide.", "invalid_json");
}

export function validate<T>(schema: ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) throw new AiError("La réponse du modèle ne respecte pas le format attendu : " + r.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "racine"} ${i.message}`).join(" ; "), "invalid_json");
  return r.data;
}

export function parseAndValidate<T>(schema: ZodType<T>, text: string): T {
  return validate(schema, extractJson(text));
}

/** Message ajouté au prompt pour la seconde tentative quand la première réponse est invalide. */
export const RETRY_SUFFIX = "\n\nTa réponse précédente n'était pas un JSON valide ou ne respectait pas le format demandé. Réponds UNIQUEMENT avec l'objet JSON demandé, sans texte autour.";
