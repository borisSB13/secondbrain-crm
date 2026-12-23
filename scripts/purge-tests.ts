/**
 * Maintenance : suppression logique des comptes et contacts créés à la main dans l'app (mêmes règles que
 * Admin › Fiches de test : journal d'audit « create » sans lot d'import, comptes non importés, non supprimés).
 *   npx tsx scripts/purge-tests.ts                 → liste seulement (aucune écriture)
 *   npx tsx scripts/purge-tests.ts --apply [--expect-accounts N] [--expect-contacts M]
 * Avec --expect-*, rien n'est supprimé si les nombres trouvés diffèrent (garde-fou).
 * Le mode liste affiche aussi l'inventaire de la base (comptes et contacts actifs, imports), et --scope all vise
 * TOUS les comptes et contacts actifs (base d'essai avant la migration finale) : --expect-* obligatoires.
 */
import { createPrisma } from "@sbcrm/db";

const arg = (k: string): string | null => { const i = process.argv.indexOf(k); return i >= 0 ? (process.argv[i + 1] ?? "") : null; };
const apply = process.argv.includes("--apply");
const expA = arg("--expect-accounts"), expC = arg("--expect-contacts");
const scopeAll = arg("--scope") === "all";

async function main() {
  const db = createPrisma();
  const created = await db.auditLog.findMany({ where: { entity: { in: ["account", "contact"] }, action: "create", batchId: null }, select: { entity: true, entityId: true, userCode: true } });
  const accIds = [...new Set(created.filter((c) => c.entity === "account").map((c) => c.entityId))];
  const ctIds = [...new Set(created.filter((c) => c.entity === "contact").map((c) => c.entityId))];
  // Inventaire de la base (pour savoir ce que contient la production avant d'agir)
  const [nAcc, nCt, nIx, imports] = await Promise.all([db.account.count({ where: { deletedAt: null } }), db.contact.count({ where: { deletedAt: null } }), db.interaction.count({ where: { deletedAt: null } }), db.importArchive.findMany({ orderBy: { importedAt: "desc" }, take: 5 })]);
  console.log(`Inventaire : ${nAcc} compte(s) actif(s), ${nCt} contact(s) actif(s), ${nIx} interaction(s) active(s)`);
  for (const i of imports) console.log(`  import JSON du ${i.importedAt.toISOString().slice(0, 16)} : ${JSON.stringify(i).slice(0, 300)}`);
  if (nAcc <= 40) for (const a of await db.account.findMany({ where: { deletedAt: null }, select: { name: true, importId: true, createdAt: true, _count: { select: { contacts: { where: { deletedAt: null } } } } }, orderBy: { name: "asc" } })) console.log(`  · ${a.name} · ${a._count.contacts} contact(s) · import ${a.importId ?? "—"} · ${a.createdAt.toISOString().slice(0, 10)}`);
  const accounts = await db.account.findMany({ where: scopeAll ? { deletedAt: null } : { id: { in: accIds }, deletedAt: null, importId: null }, select: { id: true, name: true, createdAt: true, _count: { select: { contacts: { where: { deletedAt: null } } } } } });
  const own = accounts.map((a) => a.id);
  const contacts = await db.contact.findMany({ where: scopeAll ? { deletedAt: null } : { deletedAt: null, OR: [{ accountId: { in: own } }, { id: { in: ctIds } }] }, select: { id: true, firstName: true, lastName: true, accountId: true, createdAt: true, account: { select: { name: true } } } });
  if (scopeAll && (expA === null || expC === null)) { console.error("::error::--scope all exige --expect-accounts et --expect-contacts"); process.exitCode = 2; await db.$disconnect(); return; }
  console.log(`${scopeAll ? "Comptes actifs (périmètre : tous)" : "Comptes créés dans l'app"} : ${accounts.length}`);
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
