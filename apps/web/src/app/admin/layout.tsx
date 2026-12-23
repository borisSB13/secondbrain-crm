import { getDb } from "@/lib/db";
import { notionReadAvailable } from "@/lib/notion/pages";
import { gsyncSettings } from "@/lib/admin/gsync";
import AdminSide from "./AdminSide";

export const dynamic = "force-dynamic";

/** Admin : barre latérale (Données · Intégrations · Listes de valeurs · Réglages) + contenu de l'onglet. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const db = getDb();
  const [lists, events, pending, gs, notion, deals, tests] = await Promise.all([
    db.valueList.groupBy({ by: ["kind"], _count: { _all: true } }),
    db.event.count(),
    db.granolaMeeting.count({ where: { status: { in: ["pending", "proposed"] } } }),
    gsyncSettings(),
    db.notionMigration.count({ where: { status: "pending" } }),
    db.deal.count({ where: { deletedAt: null } }),
    db.auditLog.count({ where: { entity: { in: ["account", "contact"] }, action: "create", batchId: null } }),
  ]);
  const n = (k: string) => lists.find((l) => l.kind === k)?._count._all ?? 0;
  const lastFetch = Object.values(gs.fetched).map((d) => new Date(d).getTime()).sort((a, b) => b - a)[0];
  const gsCol = !Object.keys(gs.tokens).length ? "#C3CCD8" : lastFetch && Date.now() - lastFetch < 2 * 3600e3 ? "#4CC197" : "#E8A33D";
  const dots = { gsync: gsCol, notion: notionReadAvailable() ? "#4CC197" : "#C3CCD8", fe: (process.env.FULLENRICH_API_KEY ?? "").trim() ? "#4CC197" : "#C3CCD8" };
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-start">
      <AdminSide counts={{ ct: n("ct"), acc: n("acc"), jc: n("jc"), ap: n("ap"), ev: events, granola: pending, notion, deals, tests }} dots={dots} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
