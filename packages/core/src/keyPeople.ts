import { norm } from "./text.js";

/**
 * Catégories de poste considérées « key people » sur les évènements.
 * Règle de l'ancienne app : libellé normalisé ∈ {commercial excellence, digital, it}
 * ou identifiant « sales ops ». Marketing n'est PAS key people.
 */
export const KEY_PEOPLE_LABELS = ["commercial excellence", "digital", "it"] as const;

export function isKeyPeopleCategory(jobCategory: string, labelOf: (jc: string) => string = (x) => x): boolean {
  if (!jobCategory) return false;
  const label = norm(labelOf(jobCategory));
  return (KEY_PEOPLE_LABELS as readonly string[]).includes(label) || norm(jobCategory) === "sales ops";
}
