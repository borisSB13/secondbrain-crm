import { NextResponse } from "next/server";
import { apiUser, unauthorized } from "@/lib/me";
import { readSpreadsheet } from "@/lib/admin/import";

export const dynamic = "force-dynamic";

/** Étape 1 de l'import : lecture du fichier Excel / CSV côté serveur (feuilles + lignes en texte). */
export async function POST(req: Request) {
  if (!(await apiUser())) return unauthorized();
  const fd = await req.formData(); const file = fd.get("file");
  if (!(file instanceof File)) return NextResponse.json({ ok: false, error: "Fichier attendu" }, { status: 400 });
  if (!/\.(xlsx|xlsm|xls|csv|txt)$/i.test(file.name)) return NextResponse.json({ ok: false, error: "Format non pris en charge : utilisez .xlsx, .xls ou .csv" }, { status: 400 });
  if (file.size > 25 * 1024 * 1024) return NextResponse.json({ ok: false, error: "Fichier trop volumineux (25 Mo max)" }, { status: 400 });
  try {
    const r = readSpreadsheet(Buffer.from(await file.arrayBuffer()), file.name);
    if (!r.sheets.length) return NextResponse.json({ ok: false, error: "Aucune donnée lisible dans ce fichier" }, { status: 400 });
    return NextResponse.json({ ok: true, fileName: file.name, ...r });
  } catch (e) { return NextResponse.json({ ok: false, error: "Impossible de lire ce fichier : " + (e as Error).message }, { status: 400 }); }
}
