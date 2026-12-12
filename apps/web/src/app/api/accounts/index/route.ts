import { accountsIndex } from "@/lib/queries/accounts";

export const dynamic = "force-dynamic";

export async function GET() {
  const rows = await accountsIndex();
  return Response.json({ rows, at: Date.now() }, { headers: { "Cache-Control": "no-store" } });
}
