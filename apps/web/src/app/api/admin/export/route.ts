import { apiUser, unauthorized } from "@/lib/me";
import { getDb } from "@/lib/db";
import { csv } from "@/lib/csv";
import { fmtDate } from "@/lib/format";

export const dynamic = "force-dynamic";

/** Admin › Sauvegarde & export : CSV des comptes, contacts, interactions ou de ma liste d'appels. */
export async function GET(req: Request) {
  const me = await apiUser(); if (!me) return unauthorized(); const db = getDb();
  const kind = new URL(req.url).searchParams.get("kind") ?? "ct";
  let rows: (string | number | null | undefined)[][] = [], name = kind;
  if (kind === "acc") {
    const L = await db.account.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, include: { _count: { select: { contacts: { where: { deletedAt: null } } } } } });
    rows = [["Nom", "Région", "Pays", "Owner", "Statut", "Industrie", "Top target", "Employés", "Reps", "CRM", "NBA", "Tender", "Contacts", "Notes"], ...L.map((a) => [a.name, a.region, a.country, a.ownerCode, a.status, a.industry, a.isTarget ? "oui" : "", a.employees, a.fieldReps, a.crmInPlace, a.nbaTool, a.rfpTool, a._count.contacts, a.notes])];
  } else if (kind === "ix") {
    const L = await db.interaction.findMany({ where: { deletedAt: null }, orderBy: { date: "desc" }, include: { account: { select: { name: true } }, participants: { include: { contact: { select: { firstName: true, lastName: true } } } } } });
    rows = [["Date", "Compte", "Contacts", "Type", "Par", "Résultat", "Texte", "Notion"], ...L.map((i) => [fmtDate(i.date), i.account.name, i.participants.map((p) => `${p.contact.firstName} ${p.contact.lastName}`.trim()).join(" | "), i.type, i.authorCode, i.callOutcome ?? "", i.text, i.notionUrl])];
  } else if (kind === "call") {
    const L = await db.callListEntry.findMany({ where: { ownerCode: me, contact: { deletedAt: null } }, include: { contact: { include: { account: { select: { name: true } } } } }, orderBy: { addedAt: "asc" } });
    rows = [["Prénom", "Nom", "Compte", "Poste", "Téléphone", "Email", "Statut", "Rappel", "Note"], ...L.map((e) => [e.contact.firstName, e.contact.lastName, e.contact.account.name, e.contact.title, e.contact.phone || e.contact.phone2, e.contact.email, e.contact.status, e.callbackDate ? fmtDate(e.callbackDate) : "", e.note])];
    name = "cold-call";
  } else {
    const L = await db.contact.findMany({ where: { deletedAt: null }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }], include: { account: { select: { name: true, ownerCode: true } }, contactEvents: { select: { eventId: true } } } });
    rows = [["Prénom", "Nom", "Compte", "Owner", "Poste", "Catégorie", "Statut", "Email", "Téléphone", "Tél. 2", "LinkedIn", "Canal", "Approché par", "Campagne", "Pays", "Ville", "Événements", "Key people", "Notes"], ...L.map((c) => [c.firstName, c.lastName, c.account.name, c.account.ownerCode, c.title, c.jobCategory, c.status, c.email, c.phone, c.phone2, c.linkedinUrl, c.approachChannel, c.approachedBy, c.campaign, c.country, c.city, c.contactEvents.map((e) => e.eventId).join(" | "), c.isKeyPeople ? "oui" : "", c.notes])];
    name = "contacts";
  }
  return new Response(csv(rows), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="sbcrm-${name}-${new Date().toISOString().slice(0, 10)}.csv"` } });
}
