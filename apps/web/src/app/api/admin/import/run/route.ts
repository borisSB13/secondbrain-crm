import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { apiUser, unauthorized } from "@/lib/me";
import { runImport, type RunInput } from "@/lib/admin/import";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Étape 4 de l'import : écriture des lignes validées. */
export async function POST(req: Request) {
  const me = await apiUser(); if (!me) return unauthorized();
  const body = (await req.json()) as RunInput;
  if (!Array.isArray(body.records) || !body.def) return NextResponse.json({ ok: false, error: "Données invalides" }, { status: 400 });
  try {
    const r = await runImport(me, { fileName: String(body.fileName ?? ""), def: body.def, records: body.records.slice(0, 5000) });
    for (const p of ["/admin", "/contacts", "/comptes", "/events"]) revalidatePath(p, "layout");
    return NextResponse.json({ ok: true, ...r });
  } catch (e) { console.error("[import/run]", (e as Error).message); return NextResponse.json({ ok: false, error: "Import interrompu : voir le journal du serveur" }, { status: 500 }); }
}
