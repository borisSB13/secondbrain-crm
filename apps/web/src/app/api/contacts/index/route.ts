import { contactsIndex } from "@/lib/queries/contacts";
import { apiUser, unauthorized } from "@/lib/me";

export const dynamic = "force-dynamic";

/** Index compact de tous les contacts, filtré côté client. ~2 Mo pour 13 000 contacts. */
export async function GET() {
  if (!(await apiUser())) return unauthorized();
  const rows = await contactsIndex();
  return Response.json({ rows, at: Date.now() }, { headers: { "Cache-Control": "no-store" } });
}
