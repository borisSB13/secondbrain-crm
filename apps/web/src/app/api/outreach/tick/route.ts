import { apiUser, unauthorized } from "@/lib/me";
import { outreachTick } from "@/lib/outreach/engine";

export const dynamic = "force-dynamic";

/** Passage du moteur à la demande : utilisateur connecté, ou jeton OUTREACH_TICK_TOKEN (minuteur externe). */
export async function POST(req: Request) {
  const token = process.env.OUTREACH_TICK_TOKEN;
  const auth = req.headers.get("authorization") ?? "";
  if (!(token && auth === `Bearer ${token}`) && !(await apiUser())) return unauthorized();
  const r = await outreachTick();
  return Response.json(r, { headers: { "Cache-Control": "no-store" } });
}
