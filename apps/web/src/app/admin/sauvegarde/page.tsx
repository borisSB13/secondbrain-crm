import { getDb } from "@/lib/db";
import ImportForm from "../import/ImportForm";

export const dynamic = "force-dynamic";

/** Admin › Sauvegarde & export : exports CSV et import de l'export JSON de l'ancienne app. */
export default async function BackupPage() {
  const db = getDb();
  const [nA, nC, nI, lastArchive] = await Promise.all([db.account.count({ where: { deletedAt: null } }), db.contact.count({ where: { deletedAt: null } }), db.interaction.count({ where: { deletedAt: null } }), db.importArchive.findFirst({ orderBy: { importedAt: "desc" } }).catch(() => null)]);
  return (
    <div className="flex flex-col gap-4">
      <section className="card">
        <h1 className="text-xl font-semibold text-[var(--navy)]">Sauvegarde & export</h1>
        <div className="kpis mt-3"><div className="kpi accent"><div className="lab">Comptes</div><div className="val">{nA.toLocaleString("fr-FR")}</div></div><div className="kpi"><div className="lab">Contacts</div><div className="val">{nC.toLocaleString("fr-FR")}</div></div><div className="kpi"><div className="lab">Interactions</div><div className="val">{nI.toLocaleString("fr-FR")}</div></div></div>
        <div className="label mt-2">Exports CSV</div>
        <div className="mt-1 flex flex-wrap gap-2"><a className="btn" href="/api/admin/export?kind=acc">Comptes</a><a className="btn" href="/api/admin/export?kind=ct">Contacts</a><a className="btn" href="/api/admin/export?kind=ix">Interactions</a><a className="btn" href="/api/admin/export?kind=call">Ma liste de cold call</a></div>
        <div className="muted mt-2 text-xs">CSV « Excel France » (séparateur ; et UTF-8). La base PostgreSQL est sauvegardée automatiquement par Azure (sauvegardes quotidiennes, 7 jours).</div>
      </section>
      <section className="card">
        <h2 className="font-semibold text-[var(--navy)]">Import de l'export JSON de l'ancienne app</h2>
        <p className="muted mb-2 text-sm">Recharge la totalité des données (comptes, contacts, interactions, liens Notion, réunions Granola, événements, listes de valeurs) depuis un export JSON de l'artefact. Les fiches déjà présentes avec le même identifiant sont mises à jour.{lastArchive ? ` Dernier import : ${lastArchive.importedAt.toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}.` : ""}</p>
        <ImportForm />
      </section>
    </div>
  );
}
