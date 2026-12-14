import { getDb } from "@/lib/db";
import { getMe } from "@/lib/me";
import { notionReadAvailable } from "@/lib/notion/pages";
import { migState, migrationCounts, candidates } from "@/lib/admin/notionMigration";
import NotionPanel, { type Row } from "./NotionPanel";

export const dynamic = "force-dynamic";

/** Admin › Notes Notion → CRM : extraction des pages Notion, rapprochement automatique, validation manuelle. */
export default async function NotionMigrationPage({ searchParams }: { searchParams: Promise<{ vue?: string }> }) {
  const sp = await searchParams; await getMe(); const db = getDb();
  const view = sp.vue === "done" || sp.vue === "ignored" ? sp.vue : "pending";
  const [state, counts, todo, rows] = await Promise.all([migState(), migrationCounts(), candidates().then((c) => c.length),
    db.notionMigration.findMany({ where: { status: view }, orderBy: view === "pending" ? [{ confidence: "asc" }, { date: "desc" }] : [{ appliedAt: "desc" }, { updatedAt: "desc" }], take: view === "pending" ? 2000 : 300, include: { account: { select: { id: true, name: true } } } })]);
  const cids = [...new Set(rows.flatMap((r) => r.contactIds))];
  const cts = cids.length ? await db.contact.findMany({ where: { id: { in: cids } }, select: { id: true, firstName: true, lastName: true } }) : [];
  const nameOf = new Map(cts.map((c) => [c.id, `${c.firstName} ${c.lastName}`.trim()]));
  const list: Row[] = rows.map((r) => ({ id: r.id, url: r.url, title: r.title, date: r.date ? r.date.toISOString().slice(0, 10) : "", dateSource: r.dateSource, accountId: r.account.id, accountName: r.account.name,
    participants: r.contactIds.map((id) => ({ id, name: nameOf.get(id) ?? "?" })), action: r.action, targetIxId: r.targetIxId, targetTitle: r.targetTitle, confidence: r.confidence, status: r.status, error: r.error, interactionId: r.interactionId, hasBody: !!r.bodyHtml, bodyHtml: view === "pending" ? r.bodyHtml : "", excerpt: r.bodyText.slice(0, 160) }));
  return <NotionPanel notionOk={notionReadAvailable()} state={state} counts={counts} todo={todo} view={view} rows={list} />;
}
