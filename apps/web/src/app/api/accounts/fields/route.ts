import { NextResponse } from "next/server";
import { apiUser, unauthorized } from "@/lib/me";
import { accountFieldValues } from "@/lib/queries/accounts";

export const dynamic = "force-dynamic";

/** Valeurs existantes des champs à choix (pays, industrie, CRM, NBA, tender / RFP, voice reporting, outil marketing) pour les listes déroulantes du formulaire compte. */
export async function GET() {
  if (!(await apiUser())) return unauthorized();
  return NextResponse.json(await accountFieldValues(), { headers: { "Cache-Control": "no-store" } });
}
