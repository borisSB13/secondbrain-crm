import { getDb } from "@/lib/db";
import { getConfig } from "@/lib/config";
import { getMe } from "@/lib/me";
import ImportWizard from "./ImportWizard";
import ImportHistory from "./ImportHistory";

export const dynamic = "force-dynamic";

/** Admin › Import de contacts : fichier Excel / CSV → mapping → dédoublonnage → import, et historique annulable. */
export default async function ImportPage() {
  const me = await getMe(); const cfg = await getConfig(); const db = getDb();
  const [runs, campaigns, countries] = await Promise.all([
    db.importRun.findMany({ orderBy: { ranAt: "desc" }, take: 30 }),
    db.contact.findMany({ where: { deletedAt: null, NOT: { campaign: "" } }, distinct: ["campaign"], select: { campaign: true }, orderBy: { campaign: "asc" } }),
    db.account.findMany({ where: { deletedAt: null, NOT: { country: "" } }, distinct: ["country"], select: { country: true }, orderBy: { country: "asc" } }),
  ]);
  const evCounts = await db.contactEvent.groupBy({ by: ["eventId"], _count: { _all: true }, where: { contact: { deletedAt: null } } });
  const lists = { ct: cfg.ct.map((x) => ({ value: x.value, label: x.label, color: x.color })), jc: cfg.jc.map((x) => ({ value: x.value, label: x.label })), ap: cfg.ap.map((x) => ({ value: x.value, label: x.label })), events: cfg.events.map((e) => ({ id: e.id, label: e.label, date: e.dateFrom ?? "", n: evCounts.find((c) => c.eventId === e.id)?._count._all ?? 0 })), users: cfg.users, campaigns: campaigns.map((c) => c.campaign), countries: countries.map((c) => c.country), aliases: cfg.aliases.jc ?? {} };
  const history = runs.map((r) => { const d = r.mergeDetails as { undoneAt?: string } | null; return { id: r.id, file: r.file, by: r.byCode, at: r.ranAt.toISOString(), nC: r.contactsAdded, nM: r.merged, nA: r.accountsAdded, ev: r.eventId, undone: d?.undoneAt ?? "" }; });
  return (
    <div className="flex flex-col gap-4">
      <ImportWizard lists={lists} me={me} />
      <ImportHistory runs={history} />
    </div>
  );
}
