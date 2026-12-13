import { accountsIndex } from "@/lib/queries/accounts";
import { apiUser, unauthorized } from "@/lib/me";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await apiUser())) return unauthorized();
  const rows = await accountsIndex();
  return Response.json({ rows, at: Date.now() }, { headers: { "Cache-Control": "no-store" } });
}
