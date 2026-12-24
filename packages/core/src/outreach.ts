/**
 * Outreach (Lead Zeppelin intégré au CRM) : types des templates et campaigns, règles de planification
 * (jours, fenêtre d'envoi, rythme aléatoire, plafonds, jours fériés), conditions des étapes, rendu des
 * variables et des liens. Pur : utilisable côté serveur, côté client et dans les tests.
 */
import { addDays } from "./coldcall";

export type OutreachStepType = "invite" | "email" | "limsg" | "inmail" | "branch" | "task";
export type OutreachWhen = "always" | "notconnected" | "nocall" | "notregistered" | "registered" | "attended" | "noshow" | "nomeeting";
export type OutreachTaskKind = "voice" | "call" | "reply" | "custom";
export type OutreachBranchKind = "voice" | "limsg" | "inmail" | "call" | "skip";
export type OutreachChannel = "email" | "invite" | "limsg" | "inmail";
export type OutreachSender = "owner" | "BL" | "PM" | "LO";

export interface OutreachVersion { name: string; subject: string; body: string }
export interface OutreachBranchYes { kind: OutreachBranchKind; versions: OutreachVersion[] }
export interface OutreachBranchNo { after: number; kind: OutreachBranchKind; versions: OutreachVersion[] }
export interface OutreachStep {
  type: OutreachStepType;
  /** jour (ou début de fenêtre) compté depuis J+0 : date d'entrée dans la campaign, ou date de l'évènement si le template est ancré */
  day: number;
  /** fin de fenêtre (cold call, branche) */
  dayTo?: number | null;
  when: OutreachWhen;
  /** email : réponse dans le fil de l'email précédent (pas d'objet) */
  reply?: boolean;
  /** type de tâche quand type = task */
  task?: OutreachTaskKind;
  /** cold call : nombre d'essais */
  attempts?: number;
  /** consigne interne (jamais envoyée) */
  note?: string;
  at?: string;
  versions?: OutreachVersion[];
  yes?: OutreachBranchYes;
  no?: OutreachBranchNo;
}
export interface OutreachRules {
  reply?: { task: "voice" | "reply" | "none" };
  meeting?: "stop";
  optout?: "stop";
  ooo?: { on: boolean; days: number };
  bounce?: "linkedin" | "stop";
  accept?: boolean;
}
export interface OutreachAnchor { date: string; label: string }
export interface OutreachTemplateData { name: string; purpose: string; targets: string; note: string; anchor: OutreachAnchor | null; rules: OutreachRules; steps: OutreachStep[] }

export const STEP_LABELS: Record<OutreachStepType, string> = { invite: "Invitation LinkedIn", branch: "Selon la connexion LinkedIn", email: "Email automatique", limsg: "Message LinkedIn", inmail: "InMail", task: "Tâche manuelle" };
export const TASK_LABELS: Record<OutreachTaskKind, string> = { voice: "Note vocale LinkedIn", call: "Cold call (liste Chasse)", reply: "Répondre manuellement", custom: "Autre tâche" };
export const WHEN_LABELS: Record<OutreachWhen, string> = { always: "Toujours", notconnected: "Si pas encore connecté sur LinkedIn", nocall: "Si aucun appel abouti", notregistered: "Non inscrits au webinar", registered: "Inscrits au webinar", attended: "Présents au webinar", noshow: "Inscrits absents", nomeeting: "Sans RDV pris" };
export const BRANCH_YES_LABELS: Record<string, string> = { voice: "Note vocale LinkedIn (tâche)", limsg: "Message LinkedIn automatique" };
export const BRANCH_NO_LABELS: Record<string, string> = { inmail: "InMail automatique", call: "Cold call (liste Chasse)", skip: "Passer l'étape" };
export const SENDER_LABELS: Record<OutreachSender, string> = { owner: "Propriétaire du contact (Paul ou Boris)", PM: "Paul", BL: "Boris", LO: "Lola (adresse marketing)" };
export const CHANNEL_LABELS: Record<OutreachChannel, string> = { email: "Email", invite: "Invitation LinkedIn", limsg: "Message LinkedIn", inmail: "InMail" };
export const INVITE_MAX = 300;

/** Libellé court d'une étape (listes, suivi, historique). */
export function stepLabel(s: OutreachStep): string {
  if (s.type === "task") return s.task === "call" ? "Cold call (Chasse)" : s.task === "voice" ? "Note vocale LinkedIn" : s.task === "reply" ? "Répondre manuellement" : "Tâche";
  if (s.type === "branch") return `${s.yes?.kind === "voice" ? "Note vocale" : "Message LinkedIn"} / ${s.no?.kind === "inmail" ? "InMail" : s.no?.kind === "call" ? "Cold call" : "—"}`;
  if (s.type === "email") return s.reply ? "Email (fil)" : "Email";
  return STEP_LABELS[s.type];
}
/** Canal consommant un plafond pour une étape résolue (branche : selon l'issue). */
export function stepChannel(s: OutreachStep, branch?: "yes" | "no"): OutreachChannel | null {
  if (s.type === "email") return "email";
  if (s.type === "invite") return "invite";
  if (s.type === "limsg") return "limsg";
  if (s.type === "inmail") return "inmail";
  if (s.type === "branch") { const k = branch === "yes" ? s.yes?.kind : s.no?.kind; return k === "limsg" ? "limsg" : k === "inmail" ? "inmail" : null; }
  return null;
}
export const dayLabel = (s: OutreachStep): string => (s.dayTo != null && s.dayTo !== s.day ? `J${s.day >= 0 ? "+" : ""}${s.day} à J${s.dayTo >= 0 ? "+" : ""}${s.dayTo}` : `J${s.day >= 0 ? "+" : ""}${s.day}`);

/** Date (AAAA-MM-JJ) à laquelle une étape est due pour un prospect. */
export function stepDueDate(baseISO: string, s: OutreachStep, shiftDays = 0): string { return addDays(baseISO, s.day + shiftDays); }
/** Fin de fenêtre d'une étape (cold call, branche) ; sinon la date due. */
export function stepWindowEnd(baseISO: string, s: OutreachStep, shiftDays = 0): string { return addDays(baseISO, (s.dayTo ?? s.day) + shiftDays); }

/** Variables : {{FirstName}} · {{Company}} · {{Sender}} (autres jetons laissés tels quels). */
export function renderVars(text: string, vars: { FirstName?: string; Company?: string; Sender?: string; [k: string]: string | undefined }): string {
  return text.replace(/\{\{\s*([\w ]+?)\s*\}\}/g, (m, k: string) => { const v = vars[k.trim()]; return v == null ? m : v; });
}
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const LINK = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
/** Email : liens [mot](url) → <a href>, paragraphes → HTML simple. */
export function linksToHtml(text: string): string {
  const paras = text.split(/\n{2,}/).map((p) => esc(p).replace(/\n/g, "<br>").replace(LINK, (_m, w, u) => `<a href="${u}">${w}</a>`));
  return paras.map((p) => `<p>${p}</p>`).join("\n");
}
/** LinkedIn (pas de lien sur un mot) : « mot url ». */
export function linksToPlain(text: string): string { return text.replace(LINK, (_m, w, u) => `${w} ${u}`); }
export function stripLinks(text: string): string { return text.replace(LINK, (_m, w) => w); }

/** Conditions d'une étape, évaluées juste avant de l'enclencher. */
export interface WhenContext { connected: boolean; callConnected: boolean; participation: "" | "registered" | "attended" | "noshow"; meeting: boolean }
export function evalWhen(when: OutreachWhen, c: WhenContext): boolean {
  switch (when) {
    case "always": return true;
    case "notconnected": return !c.connected;
    case "nocall": return !c.callConnected;
    case "notregistered": return c.participation === "";
    case "registered": return c.participation !== "";
    case "attended": return c.participation === "attended";
    case "noshow": return c.participation === "noshow";
    case "nomeeting": return !c.meeting;
    default: return true;
  }
}

/* ---------- Réglages (Règles) ---------- */
export interface OutreachSettings {
  window: { from: string; to: string; days: number[] };
  gapMin: number; gapMax: number;
  caps: Record<OutreachChannel, number>;
  ramp: { on: boolean; start: number; perWeek: number };
  holidays: boolean;
  reenrollDays: number;
  /** mode essai : les envois partent vers les adresses de test (ou ne partent pas) */
  dryRun: boolean;
  testEmails: string[];
  replyTask: boolean;
}
export const DEFAULT_OUTREACH_SETTINGS: OutreachSettings = {
  window: { from: "08:30", to: "18:00", days: [1, 2, 3, 4, 5] }, gapMin: 4, gapMax: 11,
  caps: { email: 40, invite: 20, limsg: 50, inmail: 50 }, ramp: { on: true, start: 5, perWeek: 5 }, holidays: true, reenrollDays: 90, dryRun: true, testEmails: [], replyTask: false,
};
const hm = (v: unknown, d: string) => (typeof v === "string" && /^\d{2}:\d{2}$/.test(v) ? v : d);
const num = (v: unknown, d: number, min = 0, max = 100000) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : d);
export function normalizeOutreachSettings(raw: unknown): OutreachSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>; const D = DEFAULT_OUTREACH_SETTINGS;
  const w = (r.window && typeof r.window === "object" ? r.window : {}) as Record<string, unknown>;
  const caps = (r.caps && typeof r.caps === "object" ? r.caps : {}) as Record<string, unknown>;
  const ramp = (r.ramp && typeof r.ramp === "object" ? r.ramp : {}) as Record<string, unknown>;
  const days = Array.isArray(w.days) ? w.days.filter((x): x is number => typeof x === "number" && x >= 0 && x <= 6) : D.window.days;
  return {
    window: { from: hm(w.from, D.window.from), to: hm(w.to, D.window.to), days: days.length ? days : D.window.days },
    gapMin: num(r.gapMin, D.gapMin, 1, 120), gapMax: Math.max(num(r.gapMax, D.gapMax, 1, 240), num(r.gapMin, D.gapMin, 1, 120)),
    caps: { email: num(caps.email, D.caps.email), invite: num(caps.invite, D.caps.invite), limsg: num(caps.limsg, D.caps.limsg), inmail: num(caps.inmail, D.caps.inmail) },
    ramp: { on: ramp.on !== false, start: num(ramp.start, D.ramp.start), perWeek: num(ramp.perWeek, D.ramp.perWeek) },
    holidays: r.holidays !== false, reenrollDays: num(r.reenrollDays, D.reenrollDays, 0, 3650), dryRun: r.dryRun !== false,
    testEmails: Array.isArray(r.testEmails) ? r.testEmails.filter((x): x is string => typeof x === "string").map((x) => x.trim()).filter(Boolean) : [],
    replyTask: r.replyTask === true,
  };
}

/** Plafond du jour pour un compte : montée en charge sur les invitations d'un compte récent. */
export function dailyCap(channel: OutreachChannel, s: OutreachSettings, rampStartISO: string | null, todayISO: string): number {
  const cap = s.caps[channel];
  if (channel !== "invite" || !s.ramp.on || !rampStartISO) return cap;
  const weeks = Math.max(0, Math.floor((Date.parse(todayISO) - Date.parse(rampStartISO)) / (7 * 86400000)));
  return Math.min(cap, s.ramp.start + s.ramp.perWeek * weeks);
}

/* ---------- Fuseaux et jours fériés ---------- */
const TZ: Record<string, string> = {
  france: "Europe/Paris", fr: "Europe/Paris", germany: "Europe/Berlin", de: "Europe/Berlin", deutschland: "Europe/Berlin", switzerland: "Europe/Zurich", ch: "Europe/Zurich", suisse: "Europe/Zurich",
  denmark: "Europe/Copenhagen", dk: "Europe/Copenhagen", spain: "Europe/Madrid", es: "Europe/Madrid", italy: "Europe/Rome", it: "Europe/Rome", "united kingdom": "Europe/London", uk: "Europe/London", gb: "Europe/London", england: "Europe/London",
  netherlands: "Europe/Amsterdam", nl: "Europe/Amsterdam", belgium: "Europe/Brussels", be: "Europe/Brussels", sweden: "Europe/Stockholm", se: "Europe/Stockholm", norway: "Europe/Oslo", finland: "Europe/Helsinki", austria: "Europe/Vienna", at: "Europe/Vienna",
  portugal: "Europe/Lisbon", pt: "Europe/Lisbon", ireland: "Europe/Dublin", ie: "Europe/Dublin", poland: "Europe/Warsaw", pl: "Europe/Warsaw", "czech republic": "Europe/Prague", czechia: "Europe/Prague", hungary: "Europe/Budapest", greece: "Europe/Athens", romania: "Europe/Bucharest",
  "united states": "America/New_York", us: "America/New_York", usa: "America/New_York", canada: "America/Toronto", ca: "America/Toronto", brazil: "America/Sao_Paulo", mexico: "America/Mexico_City", argentina: "America/Argentina/Buenos_Aires",
  japan: "Asia/Tokyo", jp: "Asia/Tokyo", china: "Asia/Shanghai", singapore: "Asia/Singapore", india: "Asia/Kolkata", australia: "Australia/Sydney", "south korea": "Asia/Seoul", korea: "Asia/Seoul", israel: "Asia/Jerusalem", turkey: "Europe/Istanbul", uae: "Asia/Dubai", "united arab emirates": "Asia/Dubai",
};
export function tzForCountry(country: string | null | undefined, fallback = "Europe/Paris"): string {
  const k = (country ?? "").trim().toLowerCase(); return TZ[k] ?? fallback;
}
export function easter(year: number): string {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
const HOLIDAYS: Record<string, { fixed: string[]; easter: number[] }> = {
  fr: { fixed: ["01-01", "05-01", "05-08", "07-14", "08-15", "11-01", "11-11", "12-25"], easter: [1, 39, 50] },
  de: { fixed: ["01-01", "05-01", "10-03", "12-25", "12-26"], easter: [-2, 1, 39, 50] },
  ch: { fixed: ["01-01", "08-01", "12-25"], easter: [-2, 1, 39, 50] },
  dk: { fixed: ["01-01", "06-05", "12-24", "12-25", "12-26"], easter: [-3, -2, 1, 39, 50] },
  es: { fixed: ["01-01", "01-06", "05-01", "08-15", "10-12", "11-01", "12-06", "12-08", "12-25"], easter: [-2] },
  it: { fixed: ["01-01", "01-06", "04-25", "05-01", "06-02", "08-15", "11-01", "12-08", "12-25", "12-26"], easter: [1] },
  uk: { fixed: ["01-01", "12-25", "12-26"], easter: [-2, 1] },
  nl: { fixed: ["01-01", "04-27", "12-25", "12-26"], easter: [-2, 1, 39, 50] },
  be: { fixed: ["01-01", "05-01", "07-21", "08-15", "11-01", "11-11", "12-25"], easter: [1, 39, 50] },
  at: { fixed: ["01-01", "01-06", "05-01", "08-15", "10-26", "11-01", "12-08", "12-25", "12-26"], easter: [1, 39, 50, 60] },
  se: { fixed: ["01-01", "01-06", "05-01", "06-06", "12-24", "12-25", "12-26"], easter: [-2, 1, 39] },
  pt: { fixed: ["01-01", "04-25", "05-01", "06-10", "08-15", "10-05", "11-01", "12-01", "12-08", "12-25"], easter: [-2] },
  us: { fixed: ["01-01", "07-04", "12-25"], easter: [] },
  default: { fixed: ["01-01", "12-25"], easter: [1] },
};
const HOL_KEY: Record<string, string> = { france: "fr", fr: "fr", germany: "de", de: "de", deutschland: "de", switzerland: "ch", ch: "ch", suisse: "ch", denmark: "dk", dk: "dk", spain: "es", es: "es", italy: "it", it: "it", "united kingdom": "uk", uk: "uk", gb: "uk", england: "uk", netherlands: "nl", nl: "nl", belgium: "be", be: "be", austria: "at", at: "at", sweden: "se", se: "se", portugal: "pt", pt: "pt", "united states": "us", us: "us", usa: "us" };
export function isHoliday(ymd: string, country: string | null | undefined): boolean {
  const h = HOLIDAYS[HOL_KEY[(country ?? "").trim().toLowerCase()] ?? "default"];
  const year = Number(ymd.slice(0, 4)); const md = ymd.slice(5);
  if (h.fixed.includes(md)) return true;
  const e = easter(year);
  return h.easter.some((n) => addDays(e, n) === ymd);
}

/* ---------- Fenêtre d'envoi et rythme ---------- */
type Parts = { ymd: string; hm: string; dow: number };
export function localParts(d: Date, tz: string): Parts {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" });
  const p: Record<string, string> = {}; for (const x of f.formatToParts(d)) p[x.type] = x.value;
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
  return { ymd: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}`, dow };
}
/** Instant correspondant à une date et une heure locales dans un fuseau. */
export function zonedTime(ymd: string, hmv: string, tz: string): Date {
  const [h, m] = hmv.split(":").map(Number);
  let t = Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10)), h, m);
  for (let i = 0; i < 2; i++) { const p = localParts(new Date(t), tz); const want = Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10)), h, m); const got = Date.UTC(Number(p.ymd.slice(0, 4)), Number(p.ymd.slice(5, 7)) - 1, Number(p.ymd.slice(8, 10)), Number(p.hm.slice(0, 2)), Number(p.hm.slice(3, 5))); t += want - got; }
  return new Date(t);
}
export function randomGapMinutes(s: OutreachSettings, rnd: () => number = Math.random): number { return s.gapMin + Math.floor(rnd() * (s.gapMax - s.gapMin + 1)); }
/**
 * Premier créneau d'envoi : au plus tôt `from`, après l'écart aléatoire depuis le dernier envoi du même compte,
 * dans la fenêtre (jours, heures) à l'heure du prospect, hors jours fériés de son pays.
 */
export function nextSendSlot(from: Date, s: OutreachSettings, country: string | null | undefined, lastSendAt: Date | null, rnd: () => number = Math.random): Date {
  const tz = tzForCountry(country);
  let t = from.getTime();
  if (lastSendAt) t = Math.max(t, lastSendAt.getTime() + randomGapMinutes(s, rnd) * 60000);
  for (let i = 0; i < 400; i++) {
    const p = localParts(new Date(t), tz);
    const dayOk = s.window.days.includes(p.dow) && !(s.holidays && isHoliday(p.ymd, country));
    if (!dayOk || p.hm >= s.window.to) { t = zonedTime(addDays(p.ymd, 1), s.window.from, tz).getTime(); continue; }
    if (p.hm < s.window.from) { t = zonedTime(p.ymd, s.window.from, tz).getTime(); continue; }
    return new Date(t);
  }
  return new Date(t);
}

/* ---------- Critères de sélection d'une campaign ---------- */
export interface OutreachCriteria {
  eventId?: string; participation?: "all" | "registered" | "met" | "notmet" | "attended" | "noshow";
  lastContact?: "any" | "never" | "never_or_months"; months?: number;
  accountIds?: string[]; countries?: string[]; accountStatuses?: string[]; industries?: string[];
  keyPeople?: boolean; jobCategories?: string[]; owners?: string[]; contactStatuses?: string[];
  /** contacts ajoutés à la main */ manualIds?: string[];
  /** contacts décochés dans l'aperçu */ excludedIds?: string[];
}
export const PARTICIPATION_LABELS: Record<NonNullable<OutreachCriteria["participation"]>, string> = { all: "Tous", registered: "Inscrits", met: "Rencontrés", notmet: "Non rencontrés", attended: "Présents", noshow: "Inscrits absents" };
export function criteriaLabel(c: OutreachCriteria, names: { event?: (id: string) => string; account?: (id: string) => string } = {}): string {
  const parts: string[] = [];
  if (c.eventId) parts.push(`Évènement : ${names.event?.(c.eventId) ?? c.eventId}${c.participation && c.participation !== "all" ? " · " + PARTICIPATION_LABELS[c.participation].toLowerCase() : ""}`);
  if (c.lastContact === "never") parts.push("jamais contactés"); else if (c.lastContact === "never_or_months") parts.push(`jamais contactés ou pas depuis ${c.months ?? 6} mois`);
  if (c.accountIds?.length) parts.push(`Comptes : ${c.accountIds.map((a) => names.account?.(a) ?? a).join(", ")}`);
  if (c.countries?.length) parts.push(`${c.countries.length} pays`);
  if (c.accountStatuses?.length) parts.push(`statut compte ${c.accountStatuses.join(", ")}`);
  if (c.industries?.length) parts.push(c.industries.join(", "));
  if (c.keyPeople) parts.push("key people");
  if (c.jobCategories?.length) parts.push(c.jobCategories.join(", "));
  if (c.owners?.length) parts.push(`propriétaire ${c.owners.join(", ")}`);
  if (c.contactStatuses?.length) parts.push(`statut contact ${c.contactStatuses.join(", ")}`);
  if (c.manualIds?.length) parts.push(`${c.manualIds.length} ajouté${c.manualIds.length > 1 ? "s" : ""} à la main`);
  return parts.join(" · ") || "Contacts choisis un par un";
}

/* ---------- Validation des étapes ---------- */
const WHENS = new Set<string>(["always", "notconnected", "nocall", "notregistered", "registered", "attended", "noshow", "nomeeting"]);
const TYPES = new Set<string>(["invite", "email", "limsg", "inmail", "branch", "task"]);
const ver = (v: unknown): OutreachVersion => { const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>; return { name: String(o.name ?? ""), subject: String(o.subject ?? "").slice(0, 300), body: String(o.body ?? "").slice(0, 20000) }; };
const vers = (v: unknown): OutreachVersion[] => (Array.isArray(v) && v.length ? v.map(ver) : [{ name: "", subject: "", body: "" }]);
/** Nettoie une liste d'étapes venue du client (types, bornes, versions). */
export function sanitizeSteps(raw: unknown): OutreachStep[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 40).flatMap((x): OutreachStep[] => {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const type = String(o.type) as OutreachStepType; if (!TYPES.has(type)) return [];
    const s: OutreachStep = { type, day: num(o.day, 0, -365, 365), when: WHENS.has(String(o.when)) ? (String(o.when) as OutreachWhen) : "always" };
    if (o.dayTo != null && o.dayTo !== "") s.dayTo = Math.max(s.day, num(o.dayTo, s.day, -365, 365));
    if (typeof o.note === "string" && o.note) s.note = o.note.slice(0, 2000);
    if (type === "email") s.reply = o.reply === true;
    if (type === "task") { s.task = (["voice", "call", "reply", "custom"].includes(String(o.task)) ? String(o.task) : "custom") as OutreachTaskKind; if (s.task === "call") s.attempts = num(o.attempts, 3, 1, 10); }
    if (type === "branch") {
      const y = (o.yes && typeof o.yes === "object" ? o.yes : {}) as Record<string, unknown>, n = (o.no && typeof o.no === "object" ? o.no : {}) as Record<string, unknown>;
      s.yes = { kind: (["voice", "limsg"].includes(String(y.kind)) ? String(y.kind) : "voice") as OutreachBranchKind, versions: vers(y.versions) };
      s.no = { after: num(n.after, 3, 0, 60), kind: (["inmail", "call", "skip"].includes(String(n.kind)) ? String(n.kind) : "inmail") as OutreachBranchKind, versions: vers(n.versions) };
    } else s.versions = vers(o.versions);
    return [s];
  }).sort((a, b) => a.day - b.day);
}
export function sanitizeRules(raw: unknown): OutreachRules {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const r = (o.reply && typeof o.reply === "object" ? o.reply : {}) as Record<string, unknown>; const ooo = (o.ooo && typeof o.ooo === "object" ? o.ooo : {}) as Record<string, unknown>;
  return { reply: { task: (["voice", "reply", "none"].includes(String(r.task)) ? String(r.task) : "voice") as "voice" | "reply" | "none" }, meeting: "stop", optout: "stop", ooo: { on: ooo.on !== false, days: num(ooo.days, 7, 1, 60) }, bounce: o.bounce === "stop" ? "stop" : "linkedin", accept: o.accept === true };
}
/** Objet du premier email d'un template (liste des templates). */
export function firstEmailSubject(steps: OutreachStep[]): string {
  for (const s of steps) if (s.type === "email" && !s.reply) { const v = s.versions?.[0]; if (v?.subject) return v.subject; }
  return "";
}
/** Étapes « enclenchées » : atteintes par au moins un prospect actif (verrouillées en cours de campaign). */
export function lockedStepCount(prospectSteps: number[]): number { return prospectSteps.length ? Math.max(...prospectSteps) + 1 : 0; }

import seed from "./outreachTemplates.json";
/** Les 4 templates validés par Paul (maquette Lead Zeppelin), importés tels quels. */
export const OUTREACH_TEMPLATE_SEED = seed as { key: string; name: string; purpose: string; targets: string; note: string; anchor: OutreachAnchor | null; rules: unknown; steps: unknown }[];
