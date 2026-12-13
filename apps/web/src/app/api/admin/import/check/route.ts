import { NextResponse } from "next/server";
import { apiUser, unauthorized } from "@/lib/me";
import { checkRecords } from "@/lib/admin/import";
import type { ImportRecord } from "@sbcrm/core";

export const dynamic = "force-dynamic";

/** Étape 3 de l'import : dédoublonnage des enregistrements contre la base. */
export async function POST(req: Request) {
  if (!(await apiUser())) return unauthorized();
  const body = (await req.json()) as { records?: ImportRecord[]; defAcc?: string };
  if (!Array.isArray(body.records)) return NextResponse.json({ ok: false, error: "Enregistrements attendus" }, { status: 400 });
  const r = await checkRecords(body.records.slice(0, 5000), String(body.defAcc ?? "").trim());
  return NextResponse.json({ ok: true, ...r });
}
