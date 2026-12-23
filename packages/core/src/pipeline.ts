import { norm } from "./text";

/**
 * Module Pipeline (deals / forecast) : étapes, probabilités, agrégats pondérés, formats et règles d'import.
 * Montants en k€. Partagé entre serveur, client et scripts : les calculs sont identiques partout.
 */
export const PIPE_STAGES = [
  { id: "1. Discovery", label: "Discovery", p: 0.1, color: "#C3CCD8" },
  { id: "2. Evaluation", label: "Evaluation", p: 0.25, color: "#8EA4C0" },
  { id: "3. Nego", label: "Nego", p: 0.5, color: "#5B8DEF" },
  { id: "4. Legal", label: "Legal", p: 0.75, color: "#B39DDB" },
  { id: "5. Closing", label: "Closing", p: 0.9, color: "#4CC197" },
  { id: "6. Closed", label: "Closed", p: 1, color: "#2FA47C" },
  { id: "Perdu", label: "Perdu", p: 0, color: "#E9A3A1" },
] as const;
export type PipeStage = (typeof PIPE_STAGES)[number]["id"];
export const STAGE_IDS = PIPE_STAGES.map((s) => s.id) as PipeStage[];
export const STAGE_WON: PipeStage = "6. Closed";
export const STAGE_LOST: PipeStage = "Perdu";
export const STAGE_DEFAULT: PipeStage = "1. Discovery";
export const QUARTERS = ["Q1", "Q2", "Q3", "Q4"] as const;
export type Quarter = (typeof QUARTERS)[number];

export const stageIndex = (s: string): number => STAGE_IDS.indexOf(s as PipeStage);
export const stageInfo = (s: string) => PIPE_STAGES[Math.max(0, stageIndex(s))];
export const stageLabel = (s: string): string => (stageIndex(s) >= 0 ? stageInfo(s).label : s);
export const isStage = (s: unknown): s is PipeStage => typeof s === "string" && stageIndex(s) >= 0;

export type DealStatus = "open" | "won" | "lost";
export const dealStatus = (stage: string): DealStatus => (stage === STAGE_WON ? "won" : stage === STAGE_LOST ? "lost" : "open");

// ---- réglages partagés (app_settings.pipeline)
export type PipeProbabilities = Record<string, number>;
export type PipeObjectives = Record<string, { ps: number | null; arr: number | null }>;
export type PipeSettings = { probabilities: PipeProbabilities; objectives: PipeObjectives; sheetId: string };

export function defaultProbabilities(): PipeProbabilities { return Object.fromEntries(PIPE_STAGES.map((s) => [s.id, s.p])); }
const num = (v: unknown): number | null => { const n = typeof v === "string" ? parseAmount(v) : typeof v === "number" && Number.isFinite(v) ? v : null; return n; };
/** Réglages lus depuis le JSON stocké (ou settings.pipe de l'ancien export) : probabilités par défaut pour les étapes absentes, objectifs par année. */
export function normalizeSettings(raw: unknown): PipeSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as { probabilities?: Record<string, unknown>; objectives?: Record<string, { ps?: unknown; arr?: unknown }>; sheetId?: unknown };
  const probabilities = defaultProbabilities();
  for (const [k, v] of Object.entries(r.probabilities ?? {})) { const n = num(v); if (isStage(k) && n !== null && n >= 0 && n <= 1) probabilities[k] = n; }
  const objectives: PipeObjectives = {};
  for (const [y, o] of Object.entries(r.objectives ?? {})) if (/^\d{4}$/.test(y) && o && typeof o === "object") objectives[y] = { ps: num(o.ps), arr: num(o.arr) };
  return { probabilities, objectives, sheetId: typeof r.sheetId === "string" ? r.sheetId.trim() : "" };
}

// ---- calculs
export type DealLike = { stage: string; ps: number | null; arr: number | null };
export type PipeAgg = { n: number; ps: number; arr: number; psW: number; arrW: number };
export const proba = (stage: string, probs: PipeProbabilities): number => probs[stage] ?? 0;
/** Sommes brutes et pondérées (ps × proba, arr × proba) d'une liste de deals ; un montant vide compte 0. */
export function pipelineAgg(deals: DealLike[], probs: PipeProbabilities): PipeAgg {
  const a: PipeAgg = { n: 0, ps: 0, arr: 0, psW: 0, arrW: 0 };
  for (const d of deals) { const p = proba(d.stage, probs); const ps = d.ps ?? 0, arr = d.arr ?? 0; a.n++; a.ps += ps; a.arr += arr; a.psW += ps * p; a.arrW += arr * p; }
  return a;
}
export const round1 = (n: number): number => Math.round(n * 10) / 10;

// ---- formats et saisie
/** `12,5 k€`, `700 k€` (1 décimale max, virgule française) ; vide pour null. */
export function fmtK(n: number | null | undefined, unit = " k€"): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "";
  const r = round1(n); const s = (Number.isInteger(r) ? String(r) : r.toFixed(1)).replace(".", ",");
  return s + unit;
}
export const fmtPct = (p: number): string => `${Math.round(p * 100)} %`;
/** Saisie d'un montant : virgule ou point décimal, espaces tolérés ; vide → null. */
export function parseAmount(s: string | number | null | undefined): number | null {
  if (typeof s === "number") return Number.isFinite(s) ? s : null;
  const t = String(s ?? "").replace(/\s/g, "").replace(",", ".").replace(/k€$|€$/i, "");
  if (!t) return null;
  const n = Number(t); return Number.isFinite(n) ? n : null;
}
export const parseYear = (v: unknown): number | null => { const m = String(v ?? "").trim().match(/^(\d{4})(?:\.0+)?$/); return m ? Number(m[1]) : null; };
export const parseQuarter = (v: unknown): Quarter | "" => { const m = String(v ?? "").toUpperCase().match(/^(?:Q|T)?\s*([1-4])/); return m ? (`Q${m[1]}` as Quarter) : ""; };
export const quarterKey = (year: number | null | undefined, quarter: string): string => (year && quarter ? `${year}-${quarter}` : "");
export const quarterLabel = (year: number | null | undefined, quarter: string): string => (quarter && year ? `${quarter} ${year}` : quarter || (year ? String(year) : ""));

/** Étape depuis un libellé libre (import Excel) : insensible à la casse et aux accents, numéro ou nom ; défaut Discovery. */
export function matchStage(label: unknown): PipeStage {
  const s = norm(label).replace(/[^a-z0-9]+/g, " ").trim();
  if (!s) return STAGE_DEFAULT;
  for (const st of PIPE_STAGES) { const id = norm(st.id).replace(/[^a-z0-9]+/g, " ").trim(); if (s === id || s === norm(st.label)) return st.id; }
  const m = s.match(/^([1-6])\b/); if (m) return PIPE_STAGES[Number(m[1]) - 1].id;
  if (/(closed|gagn|won|sign)/.test(s)) return STAGE_WON;
  if (/(perdu|lost)/.test(s)) return STAGE_LOST;
  for (const st of PIPE_STAGES) if (s.includes(norm(st.label))) return st.id;
  return STAGE_DEFAULT;
}

// ---- import Forecast.xlsx : dédoublonnage et rattachement au compte
export const dealKey = (name: unknown, year: number | null | undefined, quarter: string): string => `${norm(name)}|${year ?? ""}|${quarter}`;
export const DEAL_STOP_WORDS = new Set(["france", "pharma", "pharmaceuticals", "global", "group", "groupe", "sante", "health", "healthcare", "laboratoires", "laboratoire", "labs", "international", "europe", "animale", "medical", "sciences", "life", "the"]);
const words = (s: unknown): string => norm(s).replace(/[^a-z0-9]+/g, " ").trim();
/**
 * Compte deviné d'après le nom du deal : nom complet du compte (sans le contenu entre parenthèses) ou son premier mot
 * (≥ 3 lettres, hors mots vides) testés comme mots entiers ; correspondance la plus longue ; null si aucune.
 */
export function matchDealAccount(dealName: unknown, accounts: { id: string; name: string }[]): string | null {
  const d = ` ${words(dealName)} `; if (d.trim().length < 3) return null;
  let best: { id: string; len: number } | null = null;
  for (const a of accounts) {
    const full = words(a.name.replace(/\([^)]*\)/g, " ")); if (full.length < 3) continue;
    const cands = [full]; const first = full.split(" ")[0]; if (first.length >= 3 && !DEAL_STOP_WORDS.has(first) && first !== full) cands.push(first);
    for (const c of cands) if (d.includes(` ${c} `) && (!best || c.length > best.len)) best = { id: a.id, len: c.length };
  }
  return best?.id ?? null;
}

// ---- historique
export type DealHistoryKind = "new" | "st" | "ps" | "arr" | "q" | "owner" | "year" | "account";
export const HISTORY_MAX = 40;
/** Libellé d'une entrée : « Evaluation → Nego », « PS 90 → 70 », « création »… */
export function historyLabel(h: { kind: string; from: string; to: string }): { text: string; from: string; to: string } {
  const k = h.kind;
  if (k === "new") return { text: "création", from: "", to: "" };
  if (k === "st") return { text: "", from: stageLabel(h.from), to: stageLabel(h.to) };
  if (k === "ps" || k === "arr") return { text: k.toUpperCase() + " ", from: h.from || "—", to: h.to || "—" };
  if (k === "q") return { text: "", from: h.from || "—", to: h.to || "—" };
  if (k === "owner") return { text: "owner ", from: h.from || "—", to: h.to || "—" };
  if (k === "year") return { text: "année ", from: h.from || "—", to: h.to || "—" };
  if (k === "account") return { text: "compte ", from: h.from || "—", to: h.to || "—" };
  return { text: k, from: h.from, to: h.to };
}
