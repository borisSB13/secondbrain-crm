import { STATUS_RANK } from "./coldcall";

/** Fusion de deux contacts : champs comparés et règle de choix par défaut (artefact cmDefault). */
export const CT_MERGE_FIELDS: [string, string][] = [
  ["accountId", "Compte"], ["firstName", "Prénom"], ["lastName", "Nom"], ["title", "Poste"], ["jobCategory", "Catégorie"], ["status", "Statut"], ["email", "Email"], ["phone", "Téléphone"], ["phone2", "Tél. secondaire"],
  ["linkedinUrl", "LinkedIn"], ["country", "Pays"], ["city", "Ville"], ["approachChannel", "Canal d'approche"], ["approachedBy", "Approché par"], ["campaign", "Campagne"], ["notes", "Notes"],
];
/** Fusion de deux comptes : champs comparés (artefact MRG_FIELDS). */
export const ACC_MERGE_FIELDS: [string, string][] = [
  ["name", "Nom"], ["region", "Région"], ["country", "Pays"], ["ownerCode", "Owner"], ["status", "Statut"], ["isTarget", "Top target"], ["industry", "Industrie"], ["crmInPlace", "CRM"], ["employees", "Employés"], ["fieldReps", "Reps / forces de vente"],
  ["segment", "Rx / OTC"], ["nbaTool", "NBA"], ["rfpTool", "Tender (RFP)"], ["voiceReporting", "Visit reports"], ["marketingTool", "Marketing"], ["notes", "Notes compte"],
];
export type MergePick = "a" | "b" | "both";
const empty = (v: unknown) => v == null || String(v).trim() === "" || v === false;

/** Règle par défaut : statut = le plus avancé, notes = les deux, champ vide → l'autre, sinon A. */
export function mergeDefault(a: Record<string, unknown>, b: Record<string, unknown>, k: string, rank?: Record<string, number>): MergePick {
  if (k === "status") { const R = rank ?? STATUS_RANK; return (R[String(b.status)] ?? 2) > (R[String(a.status)] ?? 2) ? "b" : "a"; }
  if (k === "notes") return empty(a.notes) ? "b" : empty(b.notes) ? "a" : "both";
  if (k === "accountId" || k === "name") return "a";
  return empty(a[k]) && !empty(b[k]) ? "b" : "a";
}
