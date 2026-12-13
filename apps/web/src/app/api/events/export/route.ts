import { getDb } from "@/lib/db";
import { Prisma } from "@sbcrm/db";
import { csv } from "@/lib/csv";
import { EVENT_OUTCOMES, metOutcome, norm, type Met } from "@sbcrm/core";
import { ownerName } from "@/lib/format";
import { apiUser, unauthorized } from "@/lib/me";

export const dynamic = "force-dynamic";

/** Export CSV des rencontres d'un évènement (evExport de crm.html). */
export async function GET(req: Request) {
  if (!(await apiUser())) return unauthorized();
  const eventId = new URL(req.url).searchParams.get("ev") ?? "";
  const db = getDb();
  const ev = await db.event.findUnique({ where: { id: eventId } }); if (!ev) return new Response("Évènement introuvable", { status: 404 });
  const rows = await db.contactEvent.findMany({ where: { eventId, met: { not: Prisma.DbNull }, contact: { deletedAt: null } }, include: { contact: { include: { account: { select: { name: true } } } } } });
  const body = csv([["Date", "Prénom", "Nom", "Compte", "Poste", "Email", "Téléphone", "Résultat", "Note", "Par"], ...rows.filter((r) => r.met).sort((a, b) => ((b.met as Met).at ?? 0) - ((a.met as Met).at ?? 0)).map((r) => { const m = r.met as Met, c = r.contact; return [m.at ? new Date(m.at).toLocaleString("fr-FR") : "", c.firstName, c.lastName, c.account.name, c.title, c.email, c.phone, EVENT_OUTCOMES[metOutcome(m)], m.nt ?? "", ownerName(m.by)]; })]);
  return new Response(body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="rencontres-${norm(ev.label).replace(/[^a-z0-9]+/g, "-")}.csv"` } });
}
