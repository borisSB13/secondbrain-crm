"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getMe } from "@/lib/me";
import { isStage, QUARTERS, STAGE_DEFAULT, HISTORY_MAX, quarterLabel, normalizeSettings, round1, stageIndex, proba, type PipeSettings } from "@sbcrm/core";
import { neutralize } from "@/lib/csv";
import { writePipelineSettings, writePipelinePrefs, pipelineSettings, dealRows, type PipePrefs } from "@/lib/queries/pipeline";
import { googleAccessToken, googleJson, GoogleError } from "@/lib/google";
import { randomBytes } from "node:crypto";
import type { ActionResult } from "./contacts";

const Amount = z.union([z.number(), z.string(), z.null()]).transform((v) => { if (v === null || v === "") return null; const n = typeof v === "number" ? v : Number(String(v).replace(/\s/g, "").replace(",", ".")); return Number.isFinite(n) ? n : null; });
const DealInput = z.object({
  id: z.string().trim().max(60).optional(),
  name: z.string().trim().max(200),
  accountId: z.string().trim().max(60).nullable().default(null),
  owner: z.string().trim().max(4).default(""),
  stage: z.string().default(STAGE_DEFAULT),
  year: z.union([z.number(), z.string(), z.null()]).transform((v) => { const n = Number(String(v ?? "").replace(/\.0+$/, "")); return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : null; }),
  quarter: z.string().trim().default(""),
  ps: Amount.default(null), arr: Amount.default(null),
  notes: z.string().max(20000).default(""),
  contactIds: z.array(z.string().max(60)).max(50).default([]),
});
export type DealInput = z.input<typeof DealInput>;
type Hist = { kind: string; from: string; to: string };

const fmtAmt = (n: number | null) => (n === null ? "" : String(round1(n)));
/** Différences deal avant / après → entrées d'historique (§2.2 : st, ps, arr, q ; plus owner, year via q, account). */
function diffHistory(before: { stage: string; ps: number | null; arr: number | null; quarter: string; year: number | null; ownerCode: string; accountId: string | null }, after: { stage: string; ps: number | null; arr: number | null; quarter: string; year: number | null; ownerCode: string; accountId: string | null }, accName: (id: string | null) => string): Hist[] {
  const h: Hist[] = [];
  if (before.stage !== after.stage) h.push({ kind: "st", from: before.stage, to: after.stage });
  if ((before.ps ?? null) !== (after.ps ?? null)) h.push({ kind: "ps", from: fmtAmt(before.ps), to: fmtAmt(after.ps) });
  if ((before.arr ?? null) !== (after.arr ?? null)) h.push({ kind: "arr", from: fmtAmt(before.arr), to: fmtAmt(after.arr) });
  if (before.quarter !== after.quarter || before.year !== after.year) h.push({ kind: "q", from: quarterLabel(before.year, before.quarter), to: quarterLabel(after.year, after.quarter) });
  if (before.ownerCode !== after.ownerCode) h.push({ kind: "owner", from: before.ownerCode, to: after.ownerCode });
  if ((before.accountId ?? "") !== (after.accountId ?? "")) h.push({ kind: "account", from: accName(before.accountId), to: accName(after.accountId) });
  return h;
}
async function pushHistory(tx: Parameters<Parameters<ReturnType<typeof getDb>["$transaction"]>[0]>[0], dealId: string, by: string, items: Hist[]) {
  if (!items.length) return;
  await tx.dealHistory.createMany({ data: items.map((i) => ({ dealId, userCode: by, kind: i.kind, from: i.from, to: i.to })) });
  const old = await tx.dealHistory.findMany({ where: { dealId }, orderBy: { at: "desc" }, skip: HISTORY_MAX, select: { id: true } });
  if (old.length) await tx.dealHistory.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
}
const bump = () => { revalidatePath("/pipeline"); revalidatePath("/admin/pipeline"); };

/** Création ou modification complète d'un deal (éditeur). Validations §5.5. */
export async function saveDeal(input: DealInput): Promise<ActionResult> {
  const me = await getMe();
  const p = DealInput.safeParse(input); if (!p.success) return { ok: false, error: "Données invalides" };
  const d = p.data;
  if (!d.name) return { ok: false, error: "Donne un nom au deal" };
  if (!isStage(d.stage)) return { ok: false, error: "Étape inconnue" };
  if (!d.year || !(QUARTERS as readonly string[]).includes(d.quarter)) return { ok: false, error: "Indique la signature prévue : trimestre et année" };
  const db = getDb();
  const acc = d.accountId ? await db.account.findFirst({ where: { id: d.accountId, deletedAt: null }, select: { id: true, name: true, ownerCode: true } }) : null;
  if (d.accountId && !acc) return { ok: false, error: "Compte introuvable : choisis-le dans la liste" };
  const contactIds = d.contactIds.length ? (await db.contact.findMany({ where: { id: { in: d.contactIds }, deletedAt: null }, select: { id: true } })).map((c) => c.id) : [];
  const accName = async (id: string | null) => (id ? (await db.account.findUnique({ where: { id }, select: { name: true } }))?.name ?? "" : "");
  const data = { name: d.name, accountId: acc?.id ?? null, ownerCode: d.owner, stage: d.stage, year: d.year, quarter: d.quarter, ps: d.ps, arr: d.arr, notes: d.notes, contactIds };
  if (!d.id) {
    const id = `d-${randomBytes(8).toString("base64url").replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 12)}`;
    const owner = d.owner || acc?.ownerCode || me;
    await db.$transaction(async (tx) => {
      const deal = await tx.deal.create({ data: { ...data, id, legacyId: null, ownerCode: owner, createdBy: me } });
      await pushHistory(tx, id, me, [{ kind: "new", from: "", to: "" }]);
      await audit(tx, { userCode: me, entity: "deal", entityId: id, action: "create", after: deal });
    });
    bump(); return { ok: true, id };
  }
  const before = await db.deal.findFirst({ where: { id: d.id, deletedAt: null } });
  if (!before) return { ok: false, error: "Deal introuvable" };
  const names = new Map<string | null, string>(); for (const id of [before.accountId, data.accountId]) names.set(id, await accName(id));
  const hist = diffHistory(before, data, (id) => names.get(id) ?? "");
  await db.$transaction(async (tx) => {
    const after = await tx.deal.update({ where: { id: before.id }, data: { ...data, version: { increment: 1 } } });
    await pushHistory(tx, before.id, me, hist);
    await audit(tx, { userCode: me, entity: "deal", entityId: before.id, action: "update", before, after });
  });
  bump(); return { ok: true, id: before.id };
}

/** Glisser-déposer : nouvelle étape (Kanban). */
export async function setDealStage(id: string, stage: string): Promise<ActionResult> {
  const me = await getMe(); if (!isStage(stage)) return { ok: false, error: "Étape inconnue" };
  const db = getDb(); const before = await db.deal.findFirst({ where: { id, deletedAt: null } }); if (!before) return { ok: false, error: "Deal introuvable" };
  if (before.stage === stage) return { ok: true, id };
  await db.$transaction(async (tx) => {
    await tx.deal.update({ where: { id }, data: { stage, version: { increment: 1 } } });
    await pushHistory(tx, id, me, [{ kind: "st", from: before.stage, to: stage }]);
    await audit(tx, { userCode: me, entity: "deal", entityId: id, action: "stage", before: { stage: before.stage }, after: { stage } });
  });
  bump(); return { ok: true, id };
}

/** Glisser-déposer : nouveau trimestre / année de signature (vue Par trimestre). */
export async function setDealQuarter(id: string, quarter: string, year: number): Promise<ActionResult> {
  const me = await getMe();
  if (!(QUARTERS as readonly string[]).includes(quarter) || !Number.isInteger(year) || year < 2000 || year > 2100) return { ok: false, error: "Trimestre invalide" };
  const db = getDb(); const before = await db.deal.findFirst({ where: { id, deletedAt: null } }); if (!before) return { ok: false, error: "Deal introuvable" };
  if (before.quarter === quarter && before.year === year) return { ok: true, id };
  await db.$transaction(async (tx) => {
    await tx.deal.update({ where: { id }, data: { quarter, year, version: { increment: 1 } } });
    await pushHistory(tx, id, me, [{ kind: "q", from: quarterLabel(before.year, before.quarter), to: quarterLabel(year, quarter) }]);
    await audit(tx, { userCode: me, entity: "deal", entityId: id, action: "quarter", before: { quarter: before.quarter, year: before.year }, after: { quarter, year } });
  });
  bump(); return { ok: true, id };
}

/** Suppression logique, annulable avec restoreDeal. */
export async function deleteDeal(id: string): Promise<ActionResult> {
  const me = await getMe(); const db = getDb();
  const d = await db.deal.findFirst({ where: { id, deletedAt: null } }); if (!d) return { ok: false, error: "Deal introuvable" };
  await db.$transaction(async (tx) => { await tx.deal.update({ where: { id }, data: { deletedAt: new Date() } }); await audit(tx, { userCode: me, entity: "deal", entityId: id, action: "delete", before: { deletedAt: null } }); });
  bump(); return { ok: true, id };
}
export async function restoreDeal(id: string): Promise<ActionResult> {
  const me = await getMe(); const db = getDb();
  const d = await db.deal.findFirst({ where: { id, deletedAt: { not: null } } }); if (!d) return { ok: false, error: "Deal introuvable" };
  await db.$transaction(async (tx) => { await tx.deal.update({ where: { id }, data: { deletedAt: null } }); await audit(tx, { userCode: me, entity: "deal", entityId: id, action: "restore" }); });
  bump(); return { ok: true, id };
}

/** Admin › Pipeline : probabilités (0–1), objectifs annuels, feuille Google. */
export async function savePipelineSettings(input: PipeSettings): Promise<ActionResult> {
  const me = await getMe();
  const s = normalizeSettings(input);
  if (s.sheetId && !/^[\w-]{20,80}$/.test(s.sheetId)) return { ok: false, error: "Identifiant de feuille Google invalide (la partie entre /d/ et /edit de l'URL)" };
  const before = await pipelineSettings();
  await writePipelineSettings(s);
  await getDb().auditLog.create({ data: { userCode: me, entity: "pipeline", entityId: "settings", action: "update", before, after: s } });
  bump(); return { ok: true };
}

/** Filtres et vue de la page Pipeline, mémorisés par utilisateur. */
export async function savePipelinePrefs(p: PipePrefs): Promise<void> {
  const me = await getMe();
  await writePipelinePrefs(me, p).catch(() => {});
}

/** ↗ Google Sheets : tous les deals (non filtrés, non supprimés) dans l'onglet « Pipeline » de la feuille configurée (§7.2). */
export async function exportPipelineToSheets(): Promise<ActionResult & { url?: string; n?: number }> {
  const me = await getMe(); const db = getDb();
  const settings = await pipelineSettings();
  if (!settings.sheetId) return { ok: false, error: "Aucune feuille Google configurée : Admin › Pipeline › Feuille Google." };
  const u = await db.user.findUnique({ where: { code: me }, select: { googleRefreshTokenEnc: true } });
  try {
    const token = await googleAccessToken(me, u?.googleRefreshTokenEnc ?? null);
    const [deals, contacts] = await Promise.all([dealRows(), db.contact.findMany({ where: { deletedAt: null }, select: { id: true, firstName: true, lastName: true } })]);
    const cname = new Map(contacts.map((c) => [c.id, `${c.firstName} ${c.lastName}`.trim()]));
    const order = (d: typeof deals[number]) => [d.year ?? 9999, d.quarter ? Number(d.quarter[1]) : 9, stageIndex(d.stage), d.name] as const;
    const sorted = deals.slice().sort((a, b) => { const x = order(a), y = order(b); for (let i = 0; i < 4; i++) { if (x[i] < y[i]) return -1; if (x[i] > y[i]) return 1; } return 0; });
    const t = (s: string) => neutralize(s);
    const rows: (string | number)[][] = [["Deal", "Compte", "Owner", "Étape", "Année", "Trimestre", "ARR (k€)", "PS (k€)", "Proba", "ARR pondéré", "PS pondéré", "Contacts clés", "Commentaire", "Mis à jour"]];
    for (const d of sorted) {
      const p = proba(d.stage, settings.probabilities); const dt = new Date(d.updatedAt);
      rows.push([t(d.name), t(d.accountName), d.owner, d.stage, d.year ?? "", d.quarter, d.arr ?? "", d.ps ?? "", p, round1((d.arr ?? 0) * p), round1((d.ps ?? 0) * p), t(d.contactIds.map((c) => cname.get(c) ?? "").filter(Boolean).join(", ")), t(d.notes), `${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}/${dt.getFullYear()}`]);
    }
    const base = `https://sheets.googleapis.com/v4/spreadsheets/${settings.sheetId}`;
    const meta = await googleJson<{ sheets?: { properties?: { title?: string } }[] }>(me, token, `${base}?fields=sheets.properties.title`, "GET");
    if (!meta.sheets?.some((s) => s.properties?.title === "Pipeline")) await googleJson(me, token, `${base}:batchUpdate`, "POST", { requests: [{ addSheet: { properties: { title: "Pipeline" } } }] });
    await googleJson(me, token, `${base}/values/${encodeURIComponent("Pipeline!A1:N")}:clear`, "POST", {});
    await googleJson(me, token, `${base}/values/${encodeURIComponent("Pipeline!A1")}?valueInputOption=RAW`, "PUT", { values: rows });
    await db.auditLog.create({ data: { userCode: me, entity: "pipeline", entityId: "sheets", action: "export", after: { n: sorted.length } } });
    return { ok: true, url: `https://docs.google.com/spreadsheets/d/${settings.sheetId}/edit`, n: sorted.length };
  } catch (e) {
    if (e instanceof GoogleError) return { ok: false, error: e.code === "http" && /403/.test(e.message) ? "Accès Google Sheets refusé : reconnecte-toi avec Google en acceptant « Google Sheets » (Mon profil)." : e.message };
    console.error("[pipeline/sheets]", (e as Error).message);
    return { ok: false, error: "Export impossible : voir le journal du serveur" };
  }
}
