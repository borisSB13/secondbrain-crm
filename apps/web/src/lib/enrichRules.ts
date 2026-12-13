import type { EnrichKind } from "./fullenrich";
/**
 * Règles d'économie de crédits : pas de recherche si le champ est déjà renseigné, et blocage définitif
 * dès qu'une valeur de ce type a été signalée fausse (tant que le signalement n'est pas retiré).
 */
export function enrichBlockReason(c: { email: string; phone: string; badEmails: string[]; badPhones: string[] }, kind: EnrichKind): string | null {
  if (kind === "em") {
    if (c.badEmails.length) return "Email signalé faux : enrichissement FullEnrich bloqué pour ne pas dépenser de crédits inutilement.";
    if (c.email.trim()) return "Email déjà renseigné : enrichissement FullEnrich inutile.";
  } else {
    if (c.badPhones.length) return "Numéro signalé faux : enrichissement FullEnrich bloqué pour ne pas dépenser de crédits inutilement.";
    if (c.phone.trim()) return "Téléphone déjà renseigné : enrichissement FullEnrich inutile.";
  }
  return null;
}
