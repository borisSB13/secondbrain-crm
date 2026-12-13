import { norm } from "./text";

/** Régions commerciales des comptes (ordre d'affichage). */
export const REGIONS = ["Europe", "NORAM", "LATAM", "JAPAC"] as const;
export type Region = (typeof REGIONS)[number];

const NORAM = ["US", "Canada"];
const LATAM = ["Mexico", "Brazil", "Argentina", "Colombia", "Chile", "Peru", "Uruguay", "Venezuela", "Ecuador", "Bolivia", "Paraguay", "Costa Rica", "Panama", "Guatemala", "Cuba", "Dominican Republic", "Puerto Rico"];
const JAPAC = ["Japan", "China", "India", "Australia", "New Zealand", "Singapore", "South Korea", "Vietnam", "Thailand", "Indonesia", "Malaysia", "Philippines", "Taiwan", "Hong Kong", "Pakistan", "Bangladesh", "Sri Lanka"];
const k = (x: string) => norm(x).replace(/[^a-z0-9]+/g, " ").trim();
const inList = (c: string, l: string[]) => l.some((x) => k(x) === k(c));

/** Région d'un pays canonique (sortie de `countryOf`). Europe couvre aussi Moyen-Orient et Afrique (ex-EMEA). Vide si le pays est inconnu : l'IA tranche à l'import. */
export function regionOfCountry(c: string): Region | "" {
  if (!c) return "";
  if (inList(c, NORAM)) return "NORAM";
  if (inList(c, LATAM)) return "LATAM";
  if (inList(c, JAPAC)) return "JAPAC";
  // pays canonique connu (table des alias) ou pays non reconnu mais européen par défaut ? Non : seuls les pays reconnus donnent une région.
  return KNOWN_EUROPE_MEA.has(k(c)) ? "Europe" : "";
}
const KNOWN_EUROPE_MEA = new Set(["France", "UK", "Germany", "Spain", "Italy", "Belgium", "Switzerland", "Denmark", "Netherlands", "Poland", "Sweden", "Austria", "Ireland", "Finland", "Norway", "Greece", "Romania", "Hungary", "Turkey", "Russia", "Croatia", "Slovenia", "Serbia", "Bulgaria", "Lithuania", "Slovakia", "Estonia", "Latvia", "Cyprus", "Malta", "Iceland", "Luxembourg", "Portugal", "Ukraine", "Czechia", "UAE", "Israel", "Morocco", "Tunisia", "Egypt", "Algeria", "Lebanon", "Saudi Arabia", "Qatar", "Kuwait", "South Africa", "Monaco", "Liechtenstein", "Andorra", "Nigeria", "Kenya", "Jordan", "Bahrain", "Oman"].map(k));

