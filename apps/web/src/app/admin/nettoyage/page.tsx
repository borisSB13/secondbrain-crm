import { getMe } from "@/lib/me";
import { getDb } from "@/lib/db";
import CleanupPanel, { type TestAccount, type TestContact } from "./CleanupPanel";

export const dynamic = "force-dynamic";

/**
 * Admin › Fiches de test : comptes et contacts créés à la main dans l'app (journal d'audit « create » sans lot d'import),
 * à supprimer d'un coup avant la migration finale. Suppression logique (deleted_at), journalisée.
 */
export default async function CleanupPage() {
  await getMe();
  const db = getDb();
  const created = await db.auditLog.findMany({ where: { entity: { in: ["account", "contact"] }, action: "create", batchId: null }, select: { entity: true, entityId: true, userCode: true, at: true }, orderBy: { at: "desc" } });
  const accIds = [...new Set(created.filter((c) => c.entity === "account").map((c) => c.entityId))];
  const ctIds = [...new Set(created.filter((c) => c.entity === "contact").map((c) => c.entityId))];
  const [accounts, contacts] = await Promise.all([
    db.account.findMany({ where: { id: { in: accIds }, deletedAt: null, importId: null }, select: { id: true, name: true, ownerCode: true, createdAt: true, _count: { select: { contacts: { where: { deletedAt: null } }, interactions: { where: { deletedAt: null } }, deals: { where: { deletedAt: null } } } } } }),
    db.contact.findMany({ where: { id: { in: ctIds }, deletedAt: null }, select: { id: true, firstName: true, lastName: true, title: true, accountId: true, createdAt: true, account: { select: { name: true } }, _count: { select: { participations: true, callListEntries: true } } } }),
  ]);
  const by = new Map(created.map((c) => [`${c.entity}:${c.entityId}`, c.userCode]));
  const A: TestAccount[] = accounts.map((a) => ({ id: a.id, name: a.name, owner: a.ownerCode, by: by.get(`account:${a.id}`) ?? "", at: a.createdAt.toISOString(), contacts: a._count.contacts, interactions: a._count.interactions, deals: a._count.deals }));
  const C: TestContact[] = contacts.map((c) => ({ id: c.id, name: `${c.firstName} ${c.lastName}`.trim(), title: c.title, accountId: c.accountId, account: c.account.name, by: by.get(`contact:${c.id}`) ?? "", at: c.createdAt.toISOString(), interactions: c._count.participations, inList: c._count.callListEntries > 0 }));
  return <CleanupPanel accounts={A} contacts={C} />;
}
