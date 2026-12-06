/** Règles métier du cold call, reprises de crm.html (sessOutcome, dueState, callCfg). */

export const CALL_OUTCOMES = {
  rdv: { label: "RDV fixé", key: "1" },
  disc: { label: "Discussion (sans RDV)", key: "6" },
  int: { label: "Intéressé", key: "2" },
  nr: { label: "Messagerie / pas de réponse", key: "3" },
  cb: { label: "Rappeler le…", key: "4" },
  no: { label: "Pas intéressé", key: "5" },
  bad: { label: "Mauvais numéro de téléphone", key: "7" },
} as const;
export type CallOutcome = keyof typeof CALL_OUTCOMES;
export const CALL_OUTCOME_ORDER: CallOutcome[] = ["rdv", "disc", "int", "nr", "cb", "no", "bad"];
/** Résultats où la personne a été jointe (taux de joignabilité). */
export const CALL_REACHED = new Set<CallOutcome>(["rdv", "disc", "int", "cb", "no"]);

/** Délais de rappel automatiques (app_settings « call »). */
export type CallSettings = { nr: number; int: number };
export const DEFAULT_CALL_SETTINGS: CallSettings = { nr: 1, int: 3 };
export function callSettings(v: unknown): CallSettings {
  const o = (v && typeof v === "object" ? v : {}) as Partial<CallSettings>;
  const n = (x: unknown, d: number) => (typeof x === "number" && x >= 0 && x <= 60 ? Math.round(x) : d);
  return { nr: n(o.nr, DEFAULT_CALL_SETTINGS.nr), int: n(o.int, DEFAULT_CALL_SETTINGS.int) };
}

export type DueState = "none" | "late" | "today" | "later";
export function dueState(callbackDate: string | null | undefined, today: string): DueState {
  if (!callbackDate) return "none";
  return callbackDate < today ? "late" : callbackDate === today ? "today" : "later";
}

export function addDays(iso: string, n: number): string {
  const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}

/** Numéro normalisé pour tel: (identique à crm.html). */
export function telHref(raw: string): string {
  const v = String(raw || "").trim(); const plus = v.startsWith("+") || v.startsWith("00");
  return (plus ? "+" : "") + v.replace(/^00/, "").replace(/[^\d]/g, "");
}

export const STATUS_RANK: Record<string, number> = { "RDV confirmé": 6, "Ok pour RDV": 5, "A recontacter": 4, "Contacté": 3, "Pas adressé": 2, "Not interested": 1, "Dead": 0 };

export interface CallEffectInput {
  outcome: CallOutcome; today: string; settings: CallSettings;
  contact: { status: string; phone: string; phone2: string; badPhones: string[]; approachChannel: string };
  /** entrée courante dans la liste d'appels de l'utilisateur (null si absent) */
  current: { callbackDate: string | null; note: string } | null;
  /** date choisie pour « Rappeler le… » */
  callbackDate?: string;
  note?: string;
}
export interface CallEffect {
  /** nouvelle entrée de liste d'appels ; null = retirer de la liste */
  list: { callbackDate: string | null; note: string } | null;
  status: string | null;
  approachChannel: string | null;
  /** modifications du contact pour un mauvais numéro */
  badPhones?: string[]; phone?: string; phone2?: string; switchedToSecondary: boolean;
  /** texte de l'interaction « Call » créée */
  text: string;
  error?: string;
}

/** Effets d'un résultat d'appel : statut, liste de rappel, numéros faux, texte de l'interaction (sessOutcome de crm.html). */
export function callOutcomeEffects(p: CallEffectInput): CallEffect {
  const { outcome: oc, today, settings: cc, contact: c, current } = p;
  const note = (p.note ?? "").trim();
  let st: string | null = null; let list: CallEffect["list"] = null;
  const fresh = { callbackDate: null as string | null, note: "" };
  if (oc === "rdv") { st = "RDV confirmé"; list = null; }
  else if (oc === "disc") list = current ? { ...current, callbackDate: current.callbackDate && current.callbackDate > today ? current.callbackDate : null } : fresh;
  else if (oc === "int") { st = "Ok pour RDV"; list = { callbackDate: addDays(today, cc.int), note: "" }; }
  else if (oc === "nr") list = { callbackDate: addDays(today, cc.nr), note: "" };
  else if (oc === "cb") {
    const d = p.callbackDate ?? "";
    if (!d) return { list: current, status: null, approachChannel: null, switchedToSecondary: false, text: "", error: "Choisis une date" };
    if (d < today) return { list: current, status: null, approachChannel: null, switchedToSecondary: false, text: "", error: "Choisis une date à venir" };
    list = { callbackDate: d, note: "" };
  }
  else if (oc === "no") { st = "Not interested"; list = null; }
  let badPhones: string[] | undefined, phone: string | undefined, phone2: string | undefined, switched = false;
  if (oc === "bad") {
    badPhones = [...new Set([...(c.badPhones ?? []), c.phone].filter(Boolean))];
    const alts = String(c.phone2 || "").split(/[|;,\n]+/).map((x) => x.trim()).filter((x) => x && !badPhones!.includes(x) && telHref(x) !== telHref(c.phone));
    if (alts.length) { phone = alts[0]; phone2 = alts.slice(1).join(" | "); list = fresh; switched = true; } else list = null;
  }
  if (!st && c.status === "Pas adressé" && oc !== "bad") st = "Contacté";
  const text = CALL_OUTCOMES[oc].label + (oc === "bad" ? " : " + c.phone : "") + (oc === "cb" && list?.callbackDate ? ` (${fmtFr(list.callbackDate)})` : "") + (note ? " · " + note : "");
  return { list, status: st && st !== c.status ? st : null, approachChannel: c.approachChannel ? null : "Call", badPhones, phone, phone2, switchedToSecondary: switched, text };
}

function fmtFr(iso: string): string { const [y, m, d] = iso.split("-"); return `${d}/${m}/${y}`; }
