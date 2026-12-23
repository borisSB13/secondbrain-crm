/**
 * Maintenance : suppression logique des comptes et contacts créés à la main dans l'app (mêmes règles que
 * Admin › Fiches de test : journal d'audit « create » sans lot d'import, comptes non importés, non supprimés).
 *   npx tsx scripts/purge-tests.ts                 → liste seulement (aucune écriture)
 *   npx tsx scripts/purge-tests.ts --apply [--expect-accounts N] [--expect-contacts M]
 * Avec --expect-*, rien n'est supprimé si les nombres trouvés diffèrent (garde-fou).
 */
import { createPrisma } from "@sbcrm/db";

const arg = (k: string): string | null => { const i = process.argv.indexOf(k); return i >= 0 ? (process.argv[i + 1] ?? "") : null; };
const apply = process.argv.includes("--apply");
const expA = arg("--expect-accounts"), expC = arg("--expect-contacts");

async function main() {
  const db = createPrisma();
  const created = await db.auditLog.findMany({ where: { entity: { in: ["account", "contact"] }, action: "create", batchId: null }, select: { entity: true, entityId: true, userCode: true } });
  const accIds = [...new Set(created.filter((c) => c.entity === "account").map((c) => c.entityId))];
  const ctIds = [...new Set(created.filter((c) => c.entity === "contact").map((c) => c.entityId))];
  const accounts = await db.account.findMany({ where: { id: { in: accIds }, deletedAt: null, importId: null }, select: { id: true, name: true, createdAt: true, _count: { select: { contacts: { where: { deletedAt: null } } } } } });
  const own = accounts.map((a) => a.id);
  const contacts = await db.contact.findMany({ where: { deletedAt: null, OR: [{ accountId: { in: own } }, { id: { in: ctIds } }] }, select: { id: true, firstName: true, lastName: true, accountId: true, createdAt: true, account: { select: { name: true } } } });
  console.log(`Comptes créés dans l'app : ${accounts.length}`);
  for (const a of accounts) console.log(`  - ${a.name} (${a.id}) · ${a._count.contacts} contact(s) · ${a.createdAt.toISOString().slice(0, 10)}`);
  console.log(`Contacts à supprimer (créés dans l'app, ou rattachés à ces comptes) : ${contacts.length}`);
  for (const c of contacts) console.log(`  - ${c.firstName} ${c.lastName} (${c.id}) · ${c.account.name} · ${c.createdAt.toISOString().slice(0, 10)}`);
  if (!apply) { console.log("Mode liste : aucune écriture (ajoute --apply pour supprimer)."); await db.$disconnect(); return; }
  if ((expA !== null && Number(expA) !== accounts.length) || (expC !== null && Number(expC) !== contacts.length)) {
    console.error(`::error::Garde-fou : attendu ${expA ?? "?"} compte(s) et ${expC ?? "?"} contact(s), trouvé ${accounts.length} et ${contacts.length}. Rien n'a été supprimé.`);
    await db.$disconnect(); process.exitCode = 2; return;
  }
  if (!accounts.length && !contacts.length) { console.log("Rien à supprimer."); await db.$disconnect(); return; }
  const now = new Date(); const batchId = `purge-${now.getTime().toString(36)}`; const cids = contacts.map((c) => c.id);
  let interactions = 0, deals = 0;
  await db.$transaction(async (tx) => {
    const ixA = own.length ? await tx.interaction.findMany({ where: { accountId: { in: own }, deletedAt: null }, select: { id: true } }) : [];
    const ixC = cids.length ? await tx.interaction.findMany({ where: { deletedAt: null, participants: { some: { contactId: { in: cids } }, none: { contactId: { notIn: cids } } } }, select: { id: true } }) : [];
    const ixIds = [...new Set([...ixA, ...ixC].map((i) => i.id))];
    if (ixIds.length) { await tx.interaction.updateMany({ where: { id: { in: ixIds } }, data: { deletedAt: now } }); interactions = ixIds.length; }
    if (own.length) { const r = await tx.deal.updateMany({ where: { accountId: { in: own }, deletedAt: null }, data: { deletedAt: now } }); deals = r.count; }
    if (cids.length) { await tx.callListEntry.deleteMany({ where: { contactId: { in: cids } } }); await tx.noteDraft.deleteMany({ where: { contactId: { in: cids } } }); await tx.contact.updateMany({ where: { id: { in: cids } }, data: { deletedAt: now } }); }
    if (own.length) await tx.account.updateMany({ where: { id: { in: own } }, data: { deletedAt: now } });
    await tx.auditLog.createMany({ data: [
      ...cids.map((id) => ({ userCode: "BL", entity: "contact", entityId: id, action: "delete", before: { deletedAt: null }, after: { deletedAt: now.toISOString(), reason: "fiche de test (maintenance)" }, batchId })),
      ...own.map((id) => ({ userCode: "BL", entity: "account", entityId: id, action: "delete", before: { deletedAt: null }, after: { deletedAt: now.toISOString(), reason: "fiche de test (maintenance)", interactions, deals }, batchId })),
    ] });
  });
  console.log(`Supprimés (logiquement, lot ${batchId}) : ${own.length} compte(s), ${cids.length} contact(s), ${interactions} interaction(s), ${deals} deal(s).`);
  await db.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
