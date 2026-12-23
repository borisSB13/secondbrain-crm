import { NextResponse } from "next/server";
import { gsyncSettings, markGsyncFetched, tokenMatches, gsyncRows } from "@/lib/admin/gsync";

export const dynamic = "force-dynamic";

/** Lu par le script Apps Script de chaque personne (jeton dans l'URL, pas de session) : sa liste de cold call avec numéro valide. */
export async function GET(req: Request, ctx: { params: Promise<{ owner: string }> }) {
  const { owner } = await ctx.params;
  const key = new URL(req.url).searchParams.get("key") ?? "";
  const s = await gsyncSettings();
  if (!/^[A-Z]{2,4}$/.test(owner) || !tokenMatches(key, s.tokens[owner])) return NextResponse.json({ error: "jeton invalide" }, { status: 401 });
  const rows = await gsyncRows(owner);
  const at = await markGsyncFetched(owner).catch(() => new Date().toISOString());
  return NextResponse.json({ rows, at }, { headers: { "Cache-Control": "no-store" } });
}
