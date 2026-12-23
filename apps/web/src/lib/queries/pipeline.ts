import "server-only";
import { getDb } from "../db";
import { normalizeSettings, type PipeSettings } from "@sbcrm/core";

/** Deal tel que servi à la page Pipeline (montants en k€, dates en ms). */
export type DealRow = {
  id: string; name: string; accountId: string | null; accountName: string; owner: string; stage: string; year: number | null; quarter: string;
  ps: number | null; arr: number | null; notes: string; contactIds: string[]; createdBy: string; updatedAt: number; version: number;
  history: DealHistoryRow[];
};
export type DealHistoryRow = { at: number; by: string; kind: string; from: string; to: string };
export type PipeView = "kanban" | "quarter" | "table";
export type PipePrefs = { year: string; owner: string; type: "all" | "lic" | "ps"; status: "all" | "open" | "won" | "lost"; view: PipeView };
export const PIPE_SETTINGS_KEY = "pipeline";
const prefsKey = (code: string) => `prefs:pipeline:${code}`;

export async function pipelineSettings(): Promise<PipeSettings> {
  const row = await getDb().appSetting.findUnique({ where: { key: PIPE_SETTINGS_KEY } });
  return normalizeSettings(row?.value ?? null);
}
export async function writePipelineSettings(s: PipeSettings): Promise<void> {
  await getDb().appSetting.upsert({ where: { key: PIPE_SETTINGS_KEY }, create: { key: PIPE_SETTINGS_KEY, value: s }, update: { value: s } });
}

export function defaultPrefs(): PipePrefs { return { year: String(new Date().getFullYear()), owner: "all", type: "all", status: "all", view: "kanban" }; }
export async function pipelinePrefs(code: string): Promise<PipePrefs> {
  const row = await getDb().appSetting.findUnique({ where: { key: prefsKey(code) } });
  const v = (row?.value ?? {}) as Partial<PipePrefs>; const d = defaultPrefs();
  return {
    year: /^(all|\d{4})$/.test(v.year ?? "") ? (v.year as string) : d.year,
    owner: /^[A-Z]{2,4}$|^all$|^none$/.test(v.owner ?? "") ? (v.owner as string) : d.owner,
    type: ["all", "lic", "ps"].includes(v.type ?? "") ? (v.type as PipePrefs["type"]) : d.type,
    status: ["all", "open", "won", "lost"].includes(v.status ?? "") ? (v.status as PipePrefs["status"]) : d.status,
    view: ["kanban", "quarter", "table"].includes(v.view ?? "") ? (v.view as PipeView) : d.view,
  };
}
export async function writePipelinePrefs(code: string, p: PipePrefs): Promise<void> {
  await getDb().appSetting.upsert({ where: { key: prefsKey(code) }, create: { key: prefsKey(code), value: p }, update: { value: p } });
}

/** Tous les deals non supprimés, avec le nom du compte et les 12 dernières entrées d'historique. */
export async function dealRows(): Promise<DealRow[]> {
  const db = getDb();
  const deals = await db.deal.findMany({ where: { deletedAt: null }, include: { account: { select: { name: true } } }, orderBy: [{ updatedAt: "desc" }] });
  const hist = await db.dealHistory.findMany({ where: { dealId: { in: deals.map((d) => d.id) } }, orderBy: { at: "desc" } });
  const byDeal = new Map<string, DealHistoryRow[]>();
  for (const h of hist) { const arr = byDeal.get(h.dealId) ?? []; if (arr.length < 12) { arr.push({ at: h.at.getTime(), by: h.userCode, kind: h.kind, from: h.from, to: h.to }); byDeal.set(h.dealId, arr); } }
  return deals.map((d) => ({
    id: d.id, name: d.name, accountId: d.accountId, accountName: d.account?.name ?? "", owner: d.ownerCode, stage: d.stage, year: d.year, quarter: d.quarter,
    ps: d.ps, arr: d.arr, notes: d.notes, contactIds: d.contactIds, createdBy: d.createdBy, updatedAt: d.updatedAt.getTime(), version: d.version, history: byDeal.get(d.id) ?? [],
  }));
}

export async function pipelineData(code: string) {
  const [deals, settings, prefs, users] = await Promise.all([dealRows(), pipelineSettings(), pipelinePrefs(code), getDb().user.findMany({ select: { code: true, name: true }, orderBy: { code: "asc" } })]);
  return { deals, settings, prefs, users };
}
