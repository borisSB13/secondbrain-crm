import { callList } from "@/lib/queries/coldcall";
import { getMe } from "@/lib/me";
import { getConfig, labelOf } from "@/lib/config";
import { todayISO } from "@/lib/format";
import { csv } from "@/lib/csv";

export const dynamic = "force-dynamic";

/** Export CSV de la liste de cold call (callExport de crm.html). */
export async function GET(req: Request) {
  const u = new URL(req.url); const me = await getMe();
  const who = u.searchParams.get("liste") === "PM" ? "PM" : u.searchParams.get("liste") === "BL" ? "BL" : me;
  const [rows, cfg] = await Promise.all([callList(who), getConfig()]);
  const body = csv([["Prénom", "Nom", "Compte", "Poste", "Téléphone", "Tél. 2", "Email", "LinkedIn", "Statut", "Rappel", "Dernier échange"], ...rows.map((r) => [r.fn, r.ln, r.an, r.ti, r.te, r.t2, r.em, r.li, labelOf(cfg.ct, r.st), r.callbackDate ? r.callbackDate + (r.note ? " " + r.note : "") : "", r.lastLine])]);
  return new Response(body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="liste-appels-${todayISO()}.csv"` } });
}
