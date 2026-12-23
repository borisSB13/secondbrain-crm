import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { apiUser, unauthorized } from "@/lib/me";
import { getDb } from "@/lib/db";
import { readSpreadsheet } from "@/lib/admin/import";
import { pipelineSettings, writePipelineSettings } from "@/lib/queries/pipeline";
import { norm, matchStage, parseYear, parseQuarter, parseAmount, dealKey, matchDealAccount, isStage, type PipeSettings } from "@sbcrm/core";

export const dynamic = "force-dynamic";

/**
 * Admin › Pipeline › Import Forecast.xlsx (§7.1) : onglet « Pipeline » (Deal, Owner, Étape, Année, Trimestre, PS, ARR, Commentaire),
 * onglet « Paramètres » facultatif (B = étape → C = probabilité ; B = année → C = objectif PS, D = objectif ARR).
 * Dédoublonnage nom + année + trimestre ; rattachement automatique au compte d'après le nom du deal.
 */
export async function POST(req: Request) {
  const me = await apiUser(); if (!me) return unauthorized();
  const fd = await req.formData(); const file = fd.get("file");
  if (!(file instanceof File)) return NextResponse.json({ ok: false, error: "Fichier attendu" }, { status: 400 });
  if (!/\.(xlsx|xlsm|xls)$/i.test(file.name)) return NextResponse.json({ ok: false, error: "Format attendu : .xlsx" }, { status: 400 });
  if (file.size > 10 * 1024 * 1024) return NextResponse.json({ ok: false, error: "Fichier trop volumineux (10 Mo max)" }, { status: 400 });
  let sheets: { name: string; rows: string[][] }[];
  try { sheets = readSpreadsheet(Buffer.from(await file.arrayBuffer()), file.name).sheets; } catch { return NextResponse.json({ ok: false, error: "Impossible de lire ce fichier" }, { status: 400 }); }
  const pipe = sheets.find((s) => norm(s.name) === "pipeline") ?? sheets.find((s) => norm(s.name).includes("pipe"));
  if (!pipe) return NextResponse.json({ ok: false, error: "Onglet « Pipeline » introuvable" }, { status: 400 });
  const hdrIdx = pipe.rows.findIndex((r) => r.some((c) => norm(c) === "deal")); if (hdrIdx < 0) return NextResponse.json({ ok: false, error: "Colonne « Deal » introuvable dans l'onglet Pipeline" }, { status: 400 });
  const hdr = pipe.rows[hdrIdx].map((h) => norm(h));
  const col = (...names: string[]) => { for (const n of names) { const i = hdr.indexOf(n); if (i >= 0) return i; } return -1; };
  const C = { deal: col("deal"), owner: col("owner"), stage: col("etape", "étape", "stage"), year: col("annee", "année", "year"), quarter: col("trimestre", "quarter"), ps: col("ps"), arr: col("arr"), notes: col("commentaire", "notes", "comment") };
  const db = getDb();
  const [accounts, existing] = await Promise.all([db.account.findMany({ where: { deletedAt: null }, select: { id: true, name: true } }), db.deal.findMany({ where: { deletedAt: null }, select: { name: true, year: true, quarter: true } })]);
  const seen = new Set(existing.map((d) => dealKey(d.name, d.year, d.quarter)));
  const toCreate: { name: string; owner: string; stage: string; year: number | null; quarter: string; ps: number | null; arr: number | null; notes: string; accountId: string | null }[] = [];
  let ignored = 0; const unmatched: string[] = [];
  for (const r of pipe.rows.slice(hdrIdx + 1)) {
    const name = (r[C.deal] ?? "").trim(); if (!name) continue;
    const year = C.year >= 0 ? parseYear(r[C.year]) : null, quarter = C.quarter >= 0 ? parseQuarter(r[C.quarter]) : "";
    const key = dealKey(name, year, quarter); if (seen.has(key)) { ignored++; continue; } seen.add(key);
    const accountId = matchDealAccount(name, accounts); if (!accountId) unmatched.push(name);
    const owner = (C.owner >= 0 ? r[C.owner] : "").trim().toUpperCase();
    toCreate.push({ name: name.slice(0, 200), owner: /^[A-Z]{2,4}$/.test(owner) ? owner : "", stage: matchStage(C.stage >= 0 ? r[C.stage] : ""), year, quarter, ps: C.ps >= 0 ? parseAmount(r[C.ps]) : null, arr: C.arr >= 0 ? parseAmount(r[C.arr]) : null, notes: (C.notes >= 0 ? r[C.notes] : "").slice(0, 20000), accountId });
  }
  // onglet Paramètres
  const params = sheets.find((s) => /param/.test(norm(s.name)));
  const settings: PipeSettings = await pipelineSettings(); let nParams = 0;
  if (params) for (const r of params.rows) {
    const key = (r[1] ?? "").trim(); if (!key) continue;
    const st = isStage(key) ? key : null;
    if (st) { const p = parseAmount((r[2] ?? "").replace("%", "")); if (p !== null) { settings.probabilities[st] = p > 1 ? p / 100 : p; nParams++; } }
    else if (/^\d{4}$/.test(key)) { settings.objectives[key] = { ps: parseAmount(r[2]), arr: parseAmount(r[3]) }; nParams++; }
  }
  await db.$transaction(async (tx) => {
    for (const d of toCreate) {
      const id = `d-${randomBytes(8).toString("base64url").replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 12)}`;
      await tx.deal.create({ data: { id, name: d.name, ownerCode: d.owner, stage: d.stage, year: d.year, quarter: d.quarter, ps: d.ps, arr: d.arr, notes: d.notes, accountId: d.accountId, createdBy: me } });
      await tx.dealHistory.create({ data: { dealId: id, userCode: me, kind: "new" } });
    }
    if (nParams) await writePipelineSettings(settings);
    await tx.auditLog.create({ data: { userCode: me, entity: "pipeline", entityId: "import", action: "import", after: { file: file.name, created: toCreate.length, ignored, unmatched: unmatched.length, params: nParams } } });
  });
  revalidatePath("/pipeline"); revalidatePath("/admin/pipeline");
  const matched = toCreate.length - unmatched.length;
  const message = `${toCreate.length} deal${toCreate.length > 1 ? "s" : ""} importé${toCreate.length > 1 ? "s" : ""} (${matched} rattaché${matched > 1 ? "s" : ""} à un compte, ${unmatched.length} à rattacher${unmatched.length ? " : " + unmatched.join(", ") : ""}) · ${ignored} déjà présent${ignored > 1 ? "s" : ""} ignoré${ignored > 1 ? "s" : ""}${nParams ? " · paramètres et objectifs mis à jour" : ""}`;
  return NextResponse.json({ ok: true, message, created: toCreate.length, ignored, unmatched });
}
