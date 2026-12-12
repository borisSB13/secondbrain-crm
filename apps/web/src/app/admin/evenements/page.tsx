import { getDb } from "@/lib/db";
import EventsAdmin from "./EventsAdmin";

export const dynamic = "force-dynamic";

/** Admin › Événements : libellé, couleur, dates, contacts, suppression avec remplacement, ajout (sans les photos). */
export default async function EventsAdminPage() {
  const db = getDb();
  const [events, counts] = await Promise.all([db.event.findMany({ orderBy: [{ dateFrom: "desc" }, { label: "asc" }] }), db.contactEvent.groupBy({ by: ["eventId"], _count: { _all: true }, where: { contact: { deletedAt: null } } })]);
  const n = new Map(counts.map((c) => [c.eventId, c._count._all]));
  return <EventsAdmin items={events.map((e) => ({ id: e.id, label: e.label, color: e.color || "s-green", dateFrom: e.dateFrom?.toISOString().slice(0, 10) ?? "", dateTo: e.dateTo?.toISOString().slice(0, 10) ?? "", used: n.get(e.id) ?? 0 }))} />;
}
