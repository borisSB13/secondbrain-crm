import { norm } from "./text";
import { regionOfCountry, type Region } from "./regions";

/**
 * Import de contacts (Excel / CSV) : champs cibles, synonymes d'en-têtes, mapping automatique,
 * découpage des noms, clé de compte, catégorie devinée depuis le poste, pays normalisé.
 * Repris de l'artefact d'origine (crm.html) ; pur, testé unitairement.
 */
export type ImportField = "" | "fn" | "ln" | "full" | "em" | "te" | "t2" | "ti" | "jc" | "acc" | "lo" | "ci" | "li" | "cp" | "ev" | "nt" | "st" | "ap";

export const IMP_FIELDS: [ImportField, string][] = [
  ["", "— Ignorer —"], ["fn", "Prénom"], ["ln", "Nom"], ["full", "Nom complet (prénom + nom)"], ["em", "Email"], ["te", "Téléphone"], ["t2", "Tél. secondaire"],
  ["ti", "Poste"], ["jc", "Catégorie"], ["acc", "Compte / société"], ["lo", "Pays"], ["ci", "Ville"], ["li", "LinkedIn"], ["cp", "Campagne"], ["ev", "Événement"],
  ["nt", "Notes"], ["st", "Statut"], ["ap", "Canal d'approche"],
];
export const IMP_LABEL: Record<string, string> = Object.fromEntries(IMP_FIELDS);

const IMP_SYN: Record<string, string[]> = {
  ci: ["ville", "city", "town", "localite", "location city"],
  fn: ["prenom", "first name", "firstname", "first", "given name", "forename"],
  ln: ["nom", "last name", "lastname", "surname", "family name", "nom de famille", "last"],
  full: ["nom complet", "full name", "fullname", "name", "contact", "participant", "attendee", "nom prenom", "prenom nom", "contact name", "delegate", "visiteur", "visitor"],
  em: ["email", "e mail", "mail", "courriel", "adresse email", "email address", "adresse mail", "work email", "business email", "adresse e mail"],
  te: ["telephone", "tel", "phone", "mobile", "portable", "phone number", "numero", "gsm", "cell", "mobile phone", "tel mobile", "numero de telephone"],
  t2: ["telephone 2", "tel 2", "phone 2", "fixe", "office phone", "work phone", "tel fixe", "ligne directe"],
  ti: ["poste", "fonction", "function", "title", "job title", "position", "role", "job", "intitule de poste", "titre", "job function"],
  jc: ["categorie", "category", "job category", "department", "departement", "service"],
  acc: ["societe", "entreprise", "company", "organisation", "organization", "compte", "account", "employer", "structure", "laboratoire", "company name", "raison sociale", "firm", "nom de la societe", "etablissement"],
  lo: ["pays", "country", "location", "localisation", "country region", "country/region"],
  li: ["linkedin", "linkedin url", "profil linkedin", "linkedin profile", "url linkedin", "profile url"],
  cp: ["campagne", "campaign"],
  ev: ["evenement", "event", "salon", "congres", "conference", "event name"],
  nt: ["notes", "note", "commentaire", "commentaires", "comments", "comment", "remarques", "remarque"],
  st: ["statut", "status"],
  ap: ["canal", "canal d approche", "approche", "channel"],
};

/** Domaines d'emails personnels : jamais utilisés pour retrouver un compte. */
export const GENERIC_DOMAINS = new Set(["gmail.com", "yahoo.com", "yahoo.fr", "hotmail.com", "hotmail.fr", "outlook.com", "outlook.fr", "live.com", "live.fr", "icloud.com", "me.com", "orange.fr", "wanadoo.fr", "free.fr", "sfr.fr", "laposte.net", "gmx.com", "gmx.de", "web.de", "aol.com", "protonmail.com", "proton.me"]);

export const hdrKey = (h: string): string => norm(h).replace(/[^a-z0-9]+/g, " ").trim();
/** Identifiant de profil LinkedIn (après /in/), en minuscules. */
export const liKey = (u: unknown): string => { const m = String(u ?? "").toLowerCase().match(/linkedin\.com\/in\/([^/?#\s]+)/); return m ? decodeURIComponent(m[1]).replace(/\/$/, "") : ""; };
const ACC_SUFFIX = /\b(sa|sas|sasu|sarl|gmbh|ag|inc|incorporated|ltd|limited|plc|llc|spa|s p a|bv|nv|ab|as|oy|group|groupe|holding|corp|corporation|co|company|laboratoires?|labs?|france|international)\b/g;
/** Clé de rapprochement d'un nom de société (sans forme juridique ni ponctuation). */
export const accKey = (n: unknown): string => norm(n).replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").replace(ACC_SUFFIX, " ").replace(/\s+/g, " ").trim();
/** Clé « prénom nom » normalisée (vide si pas de prénom + nom). */
export const nameKey = (fn: unknown, ln: unknown): string => { const k = norm(`${fn ?? ""} ${ln ?? ""}`).replace(/\s+/g, " ").trim(); return k.includes(" ") ? k : ""; };
export const emailDomain = (em: unknown): string => { const d = String(em ?? "").toLowerCase().split("@")[1] ?? ""; return d && !GENERIC_DOMAINS.has(d) ? d : ""; };

/** Catégorie devinée d'après le poste (règles par mots-clés de l'artefact). */
export function guessJc(title: unknown): string {
  const s = norm(title); if (!s) return "";
  if (/\b(ceo|chief executive|president|directeur general|directrice generale|general manager|managing director|country manager|dg)\b/.test(s)) return "CEO";
  if (/\b(crm|veeva|salesforce)\b/.test(s)) return "CRM";
  if (/(sales op|sales operation|commercial excellence|business excellence|\bsfe\b|sales force effectiveness|excellence commerciale|effectiveness)/.test(s)) return "Sales ops";
  if (/(digital|omnichannel|omnicanal|e business|ebusiness|innovation|multichannel)/.test(s)) return "Digital";
  if (/\b(it|cio|cto|cdo|data|information|si|systemes d information|technology)\b/.test(s)) return "IT";
  if (/(marketing|\bcmo\b|brand)/.test(s)) return "CMO";
  if (/(medical|\bmsl\b|clinical|medicale)/.test(s)) return "Medical";
  if (/(tender|appels? d offres|\bkam\b|key account)/.test(s)) return "Tender";
  if (/(training|enablement|formation|learning)/.test(s)) return "Enablement";
  if (/(\bvp\b|vice|head|director|directeur|directrice|chief|chef)/.test(s)) return "VP";
  return "";
}

/** Catégorie parmi celles de l'Admin : libellé présent dans le poste, sinon règles par mots-clés ramenées à la liste. */
export function guessJcFrom(title: unknown, cats: { value: string; label: string }[], alias: (v: string) => string = (v) => v): string {
  const t = " " + norm(title).replace(/[^a-z0-9]+/g, " ") + " "; if (!t.trim()) return "";
  const cand: [string, string][] = [];
  for (const c of cats) for (const n of [c.label, c.value]) { const k = norm(n).replace(/[^a-z0-9]+/g, " ").trim(); if (k.length >= 4 && !["divers", "autre", "autres"].includes(k)) cand.push([k, c.value]); }
  cand.sort((a, b) => b[0].length - a[0].length);
  for (const [k, v] of cand) if (t.includes(" " + k + " ")) return v;
  const g = alias(guessJc(title)); return cats.some((c) => c.value === g) ? g : "";
}

/** Découpe « Prénom Nom » / « NOM Prénom » (les majuscules désignent le nom). */
export function splitName(full: unknown): { fn: string; ln: string } {
  const t = String(full ?? "").trim().split(/\s+/).filter(Boolean); if (t.length < 2) return { fn: "", ln: t[0] ?? "" };
  const caps = (w: string) => w.length > 1 && w === w.toUpperCase() && /[A-Z]/.test(w);
  if (caps(t[0]) && !caps(t[t.length - 1])) { let i = 0; while (i < t.length - 1 && caps(t[i])) i++; return { ln: t.slice(0, i).join(" "), fn: t.slice(i).join(" ") }; }
  if (caps(t[t.length - 1]) && !caps(t[0])) { let i = t.length - 1; while (i > 0 && caps(t[i - 1])) i--; return { fn: t.slice(0, i).join(" "), ln: t.slice(i).join(" ") }; }
  return { fn: t[0], ln: t.slice(1).join(" ") };
}

const CTRY_ALIAS: Record<string, string> = {
  "united kingdom": "UK", uk: "UK", england: "UK", scotland: "UK", wales: "UK", "great britain": "UK", "royaume uni": "UK", angleterre: "UK", gb: "UK",
  "united states": "US", "united states of america": "US", usa: "US", us: "US", "etats unis": "US", "czech republic": "Czechia", "republique tcheque": "Czechia", "republic czech": "Czechia", tchequie: "Czechia", czechia: "Czechia",
  "united arab emirates": "UAE", uae: "UAE", "emirats arabes unis": "UAE", dubai: "UAE",
  allemagne: "Germany", deutschland: "Germany", espagne: "Spain", espana: "Spain", italie: "Italy", italia: "Italy", belgique: "Belgium", belgie: "Belgium", suisse: "Switzerland", schweiz: "Switzerland", svizzera: "Switzerland", swizerland: "Switzerland",
  danemark: "Denmark", danmark: "Denmark", "pays bas": "Netherlands", nederland: "Netherlands", "the netherlands": "Netherlands", holland: "Netherlands", pologne: "Poland", polska: "Poland", suede: "Sweden", sverige: "Sweden", autriche: "Austria", osterreich: "Austria",
  irlande: "Ireland", finlande: "Finland", suomi: "Finland", mexique: "Mexico", bresil: "Brazil", brasil: "Brazil", turquie: "Turkey", turkiye: "Turkey", russie: "Russia", australie: "Australia", hongrie: "Hungary", singapour: "Singapore", croatie: "Croatia",
  maroc: "Morocco", roumanie: "Romania", grece: "Greece", inde: "India", norvege: "Norway", norge: "Norway", japon: "Japan", chine: "China", tunisie: "Tunisia", egypte: "Egypt", algerie: "Algeria", liban: "Lebanon", "arabie saoudite": "Saudi Arabia",
  slovenie: "Slovenia", serbie: "Serbia", bulgarie: "Bulgaria", lituanie: "Lithuania", lithunia: "Lithuania", israel: "Israel", "afrique du sud": "South Africa", "coree du sud": "South Korea", "south korea": "South Korea", luxembourg: "Luxembourg", portugal: "Portugal", canada: "Canada", ukraine: "Ukraine", slovaquie: "Slovakia", estonie: "Estonia", lettonie: "Latvia", chypre: "Cyprus", malte: "Malta", islande: "Iceland", argentine: "Argentina", colombie: "Colombia", chili: "Chile", perou: "Peru", vietnam: "Vietnam", thailande: "Thailand", indonesie: "Indonesia", malaisie: "Malaysia", "nouvelle zelande": "New Zealand", qatar: "Qatar", koweit: "Kuwait",
  france: "France", germany: "Germany", spain: "Spain", italy: "Italy", belgium: "Belgium", switzerland: "Switzerland", denmark: "Denmark", netherlands: "Netherlands", poland: "Poland", sweden: "Sweden", austria: "Austria", ireland: "Ireland", finland: "Finland", norway: "Norway", greece: "Greece", romania: "Romania", hungary: "Hungary", india: "India", japan: "Japan", china: "China", brazil: "Brazil", mexico: "Mexico", turkey: "Turkey", australia: "Australia", morocco: "Morocco", tunisia: "Tunisia", egypt: "Egypt", singapore: "Singapore", croatia: "Croatia", slovenia: "Slovenia", serbia: "Serbia", bulgaria: "Bulgaria", lithuania: "Lithuania", slovakia: "Slovakia", estonia: "Estonia", latvia: "Latvia", cyprus: "Cyprus", malta: "Malta", iceland: "Iceland", argentina: "Argentina", colombia: "Colombia", chile: "Chile", peru: "Peru", thailand: "Thailand", indonesia: "Indonesia", malaysia: "Malaysia", "new zealand": "New Zealand", kuwait: "Kuwait", "south africa": "South Africa", russia: "Russia", "saudi arabia": "Saudi Arabia", lebanon: "Lebanon", algeria: "Algeria",
};
const PLACE2CTRY: Record<string, string> = {
  "ile de france": "France", "auvergne rhone alpes": "France", "provence alpes cote d azur": "France", paca: "France", occitanie: "France", "nouvelle aquitaine": "France", "hauts de france": "France", "grand est": "France", bretagne: "France", normandie: "France", "pays de la loire": "France", "centre val de loire": "France", "bourgogne franche comte": "France", corse: "France",
  paris: "France", lyon: "France", marseille: "France", lille: "France", toulouse: "France", bordeaux: "France", nantes: "France", nice: "France", strasbourg: "France", montpellier: "France", rennes: "France", grenoble: "France", orleans: "France", tours: "France", rouen: "France", reims: "France", "aix en provence": "France", "boulogne billancourt": "France", "neuilly sur seine": "France", "la defense": "France", suresnes: "France", courbevoie: "France", "issy les moulineaux": "France", "levallois perret": "France", "saint denis": "France", puteaux: "France",
  london: "UK", manchester: "UK", cambridge: "UK", oxford: "UK", berlin: "Germany", munich: "Germany", munchen: "Germany", frankfurt: "Germany", hamburg: "Germany", cologne: "Germany", koln: "Germany", dusseldorf: "Germany", madrid: "Spain", barcelona: "Spain", barcelone: "Spain", milan: "Italy", milano: "Italy", rome: "Italy", roma: "Italy",
  brussels: "Belgium", bruxelles: "Belgium", antwerp: "Belgium", anvers: "Belgium", geneva: "Switzerland", geneve: "Switzerland", basel: "Switzerland", bale: "Switzerland", zurich: "Switzerland", lausanne: "Switzerland", copenhagen: "Denmark", copenhague: "Denmark", amsterdam: "Netherlands", lisbon: "Portugal", lisbonne: "Portugal", vienna: "Austria", vienne: "Austria", warsaw: "Poland", varsovie: "Poland", stockholm: "Sweden", dublin: "Ireland", prague: "Czechia", "new york": "US", boston: "US", "san francisco": "US",
};
const kk = (x: string) => norm(x).replace(/[^a-z0-9]+/g, " ").trim();

/** Pays canonique à partir d'un lieu libre (« Paris, Île-de-France » → France ; « Royaume-Uni » → UK). */
export function countryOf(raw: unknown): string {
  const s = String(raw ?? "").trim(); if (!s) return "";
  const canon = (x: string): string => { const k = kk(x); if (CTRY_ALIAS[k]) return CTRY_ALIAS[k]; const hit = Object.values(CTRY_ALIAS).find((c) => kk(c) === k); return hit ?? ""; };
  const segs = s.split(/[,;|/\n]| - | – /).map((x) => x.trim()).filter(Boolean);
  for (let i = segs.length - 1; i >= 0; i--) { const c = canon(segs[i]); if (c) return c; }
  for (let i = segs.length - 1; i >= 0; i--) {
    const k = kk(segs[i]); if (PLACE2CTRY[k]) return PLACE2CTRY[k];
    for (const p in PLACE2CTRY) if ((" " + k + " ").includes(" " + p + " ")) return PLACE2CTRY[p];
  }
  if (/\b\d{5}\b/.test(s) && !/[A-Za-z]{2}-\d/.test(s)) return "France";
  return segs.length === 1 ? segs[0] : segs[segs.length - 1];
}

/** Région déduite d'un lieu libre (« Royaume-Uni », « Paris », « USA »…) via `countryOf`. */
export const regionOf = (country: string | null | undefined): Region | "" => regionOfCountry(countryOf(country));

/** Ancienne valeur libre de région (France, EMEA, pays…) → région actuelle, sinon d'après le pays. */
export function migrateRegion(old: string | null | undefined, country?: string | null): Region | "" {
  const o = norm(old ?? "").replace(/[^a-z0-9]+/g, " ").trim();
  if (o === "france" || o === "emea" || o === "europe") return "Europe";
  if (o === "noram" || o === "na" || o === "north america" || o === "amerique du nord") return "NORAM";
  if (o === "latam") return "LATAM";
  if (o === "japac" || o === "apac" || o === "asia") return "JAPAC";
  return regionOf(old) || regionOf(country);
}

export type ImportColumn = { name: string; samples: string[]; vals: string[]; filled: number };

/** Ligne d'en-tête la plus probable parmi les 15 premières (celle avec le plus de textes non email / non téléphone). */
export function guessHeaderRow(rows: string[][]): number {
  let best = 0, bi = 0;
  rows.slice(0, 15).forEach((r, i) => { const n = r.filter((v) => v && !/@|^\+?[\d\s().-]{6,}$/.test(v)).length; if (n > best) { best = n; bi = i; } });
  return bi;
}

export function importColumns(rows: string[][], hdr: number): ImportColumn[] {
  const H = rows[hdr] ?? [], n = Math.max(H.length, ...rows.slice(hdr + 1, hdr + 60).map((r) => r.length), 0);
  const cols: ImportColumn[] = [];
  for (let ci = 0; ci < n; ci++) { const vals = rows.slice(hdr + 1).map((r) => r[ci] ?? "").filter(Boolean); cols.push({ name: H[ci] || `Colonne ${ci + 1}`, samples: vals.slice(0, 3), vals: vals.slice(0, 40), filled: vals.length }); }
  return cols;
}

/** Mapping automatique colonne → champ (synonyme exact 1, contenu 0.7, email 0.95, LinkedIn 0.95, téléphone 0.6). */
export function autoMap(cols: ImportColumn[]): ImportField[] {
  const scores: { ci: number; t: ImportField; sc: number }[] = [];
  cols.forEach((c, ci) => {
    const h = hdrKey(c.name);
    for (const t in IMP_SYN) {
      let sc = 0;
      for (const sy of IMP_SYN[t]) { if (h === sy) sc = Math.max(sc, 1); else if (sy.length > 3 && ` ${h} `.includes(` ${sy} `)) sc = Math.max(sc, 0.7); }
      const v = c.vals;
      if (v.length) {
        const r = (re: RegExp) => v.filter((x) => re.test(x)).length / v.length;
        if (t === "em" && r(/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i) > 0.6) sc = Math.max(sc, 0.95);
        if (t === "li" && r(/linkedin\.com/i) > 0.5) sc = Math.max(sc, 0.95);
        if (t === "te" && r(/^\+?[\d\s().-]{8,}$/) > 0.6 && !/(2|fixe|office)/.test(h)) sc = Math.max(sc, 0.6);
      }
      if (sc) scores.push({ ci, t: t as ImportField, sc });
    }
  });
  scores.sort((a, b) => b.sc - a.sc);
  const map: ImportField[] = cols.map(() => ""), used = new Set<string>();
  for (const { ci, t } of scores) { if (map[ci] || used.has(t)) continue; map[ci] = t; if (t !== "nt") used.add(t); }
  if (map.includes("ln") && !map.includes("fn") && !map.includes("full")) { const ci = map.indexOf("ln"); const v = cols[ci].vals; if (v.filter((x) => /\s/.test(x)).length > v.length * 0.6) map[ci] = "full"; }
  return map;
}

export type ImportDefaults = { evOn: boolean; ev: string; evDate: string; cp: string; ap: string; st: string; q: string; owner: string; region: string; acc: string };
export type ImportRecord = {
  i: number; row: number; fn: string; ln: string; em: string; te: string; t2: string; ti: string; jc: string; acc: string; lo: string; ci: string; li: string; cp: string; ev: string[]; nt: string; st: string; ap: string;
  /** Région du compte s'il est créé (déduite du pays, complétée par l'IA ; vide = laisser l'IA / le défaut trancher). */
  reg: string;
};
export type ImportLists = { ct: { value: string; label: string }[]; jc: { value: string; label: string }[]; ap: { value: string; label: string }[]; events: { id: string; label: string }[]; jcAlias?: (v: string) => string };

/** Construit les enregistrements à partir des lignes mappées (noms découpés, pays normalisé, statut/catégorie/canal/événement rapprochés). */
export function buildRecords(rows: string[][], hdr: number, map: ImportField[], d: ImportDefaults, L: ImportLists): ImportRecord[] {
  const out: ImportRecord[] = [];
  const findVal = (list: { value: string; label: string }[], v: string) => list.find((x) => norm(x.value) === norm(v) || norm(x.label) === norm(v))?.value ?? "";
  const evMatch = (v: string) => L.events.find((x) => norm(x.id) === norm(v) || norm(x.label) === norm(v))?.id ?? v;
  const defEv = d.evOn && d.ev.trim() ? evMatch(d.ev.trim()) : "";
  rows.slice(hdr + 1).forEach((row, ri) => {
    if (!row.some((v) => v)) return;
    const g: Record<string, string> = {};
    map.forEach((t, ci) => { const v = (row[ci] ?? "").trim(); if (!t || !v) return; if (t === "nt") g.nt = g.nt ? g.nt + " · " + v : v; else if (!g[t]) g[t] = v; });
    if (g.full && !g.fn && !g.ln) { const s = splitName(g.full); g.fn = s.fn; g.ln = s.ln; }
    else if (g.full && !g.fn && g.ln) { const f = g.full.trim(); g.fn = norm(f) === norm(g.ln) ? "" : norm(f).endsWith(" " + norm(g.ln)) ? f.slice(0, f.length - g.ln.length).trim() : f; }
    if (!g.fn && g.ln && /\s/.test(g.ln.trim())) { const s = splitName(g.ln); g.fn = s.fn; g.ln = s.ln; }
    if (!g.ln && g.fn && /\s/.test(g.fn.trim())) { const s = splitName(g.fn); g.fn = s.fn; g.ln = s.ln; }
    if (g.fn && g.ln && norm(g.ln).startsWith(norm(g.fn) + " ")) g.ln = g.ln.slice(g.fn.length).trim();
    if (g.lo) { const raw = g.lo; g.lo = countryOf(raw); if (norm(raw) !== norm(g.lo)) g.nt = (g.nt ? g.nt + " · " : "") + "Lieu : " + raw; }
    let li = g.li ?? ""; if (li && !/^https?:\/\//i.test(li) && /linkedin\.com/i.test(li)) li = "https://" + li.replace(/^\/+/, "");
    const stv = g.st ? findVal(L.ct, g.st) : "";
    const jcv = (g.jc && findVal(L.jc, g.jc)) || guessJcFrom(g.ti, L.jc, L.jcAlias) || "";
    const apv = g.ap ? findVal(L.ap, g.ap) || g.ap : d.ap;
    const evArr = [...(g.ev ? g.ev.split(/\s*[|;]\s*/).filter(Boolean).map(evMatch) : []), ...(defEv ? [defEv] : [])];
    const ev = evArr.filter((v, i) => evArr.findIndex((w) => norm(w) === norm(v)) === i);
    out.push({ i: out.length, row: ri + hdr + 2, fn: g.fn ?? "", ln: g.ln ?? "", em: (g.em ?? "").toLowerCase().replace(/^mailto:/, ""), te: g.te ?? "", t2: g.t2 ?? "", ti: g.ti ?? "", jc: jcv, acc: g.acc ?? "", lo: g.lo ?? "", ci: g.ci ?? "", li, cp: g.cp ?? d.cp, ev, nt: g.nt ?? "", st: stv || d.st, ap: apv, reg: regionOf(g.lo ?? "") });
  });
  return out;
}

/** Index des contacts et comptes existants pour le dédoublonnage. */
export type ImportIndexes = { em: Record<string, string>; li: Record<string, string>; na: Record<string, string>; nn: Record<string, string[]>; domAcc: Record<string, string>; acc: Record<string, string> };
export function buildIndexes(contacts: { id: string; fn: string; ln: string; em: string; li: string; a: string }[], accounts: { id: string; n: string }[]): ImportIndexes {
  const em: Record<string, string> = {}, li: Record<string, string> = {}, na: Record<string, string> = {}, nn: Record<string, string[]> = {}, dom: Record<string, Record<string, number>> = {};
  for (const c of contacts) {
    if (c.em) { const e = c.em.toLowerCase(); em[e] ??= c.id; const d = emailDomain(e); if (d) { dom[d] ??= {}; dom[d][c.a] = (dom[d][c.a] ?? 0) + 1; } }
    const l = liKey(c.li); if (l) li[l] ??= c.id;
    const k = nameKey(c.fn, c.ln); if (k) { na[k + "|" + c.a] ??= c.id; (nn[k] ??= []).push(c.id); }
  }
  const domAcc: Record<string, string> = {}; for (const d in dom) domAcc[d] = Object.entries(dom[d]).sort((a, b) => b[1] - a[1])[0][0];
  const acc: Record<string, string> = {}; for (const a of accounts) { const k = accKey(a.n); if (k && !acc[k]) acc[k] = a.id; }
  return { em, li, na, nn, domAcc, acc };
}

export type ImportDup = { type: string; cid?: string; soft?: boolean; row?: number; infile?: boolean };
export type Resolved = { accId: string | null; accVia: string; ok: boolean; err: string; dup: ImportDup | null };

/** Compte existant (nom, sinon domaine email, sinon compte par défaut) et doublon (email → LinkedIn → nom + compte → même nom). */
export function resolveRecord(r: ImportRecord, X: ImportIndexes, defAcc: string, accById: (id: string) => boolean): Resolved {
  let accId: string | null = null, accVia = "";
  if (r.acc) { const k = accKey(r.acc); if (X.acc[k]) { accId = X.acc[k]; accVia = "nom"; } }
  if (!accId && r.em) { const d = emailDomain(r.em); if (d && X.domAcc[d] && accById(X.domAcc[d])) { accId = X.domAcc[d]; accVia = "domaine email"; } }
  if (!accId && !r.acc && defAcc) { r.acc = defAcc; const k = accKey(r.acc); if (X.acc[k]) { accId = X.acc[k]; accVia = "nom"; } }
  const ok = !!((r.fn || r.ln || r.em) && (accId || r.acc));
  const err = !(r.fn || r.ln || r.em) ? "Ni nom ni email" : !(accId || r.acc) ? "Société manquante" : "";
  let dup: ImportDup | null = null;
  if (r.em && X.em[r.em]) dup = { type: "email", cid: X.em[r.em] };
  else if (liKey(r.li) && X.li[liKey(r.li)]) dup = { type: "LinkedIn", cid: X.li[liKey(r.li)] };
  else { const k = nameKey(r.fn, r.ln); if (k) { if (accId && X.na[k + "|" + accId]) dup = { type: "nom + compte", cid: X.na[k + "|" + accId] }; else if (X.nn[k]) dup = { type: "même nom", cid: X.nn[k][0], soft: true }; } }
  return { accId, accVia, ok, err, dup };
}

/** Clé de doublon interne au fichier (email, sinon nom + société). */
export const fileKey = (r: ImportRecord, accName: string): string => r.em || `${norm(r.fn + " " + r.ln)}|${accKey(r.acc || accName)}`;
