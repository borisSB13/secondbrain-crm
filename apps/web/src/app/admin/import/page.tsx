import Link from "next/link";
import { getDb } from "@/lib/db";
import ImportForm from "./ImportForm";

export const dynamic = "force-dynamic";

/** Admin › Import : reprise des données de l'ancienne app (export JSON), avec l'historique des imports. */
export default async function AdminImportPage() {
  const db = getDb();
  const counts = await Promise.all([db.account.count({ where: { deletedAt: null } }), db.contact.count({ where: { deletedAt: null } }), db.interaction.count({ where: { deletedAt: null } })]);
  return (
    <div className="flex flex-col gap-4">
      <div className="text-sm text-zinc-500"><Link className="link" href="/admin">Admin</Link> › Import</div>
      <section className="card">
        <h1 className="text-xl font-semibold">Import d'un export JSON</h1>
        <p className="muted mt-1 text-sm">Base actuelle : {counts[0]} comptes · {counts[1]} contacts · {counts[2]} interactions. L'import applique les alias, rattache les interactions à plusieurs participants et vérifie les comptes de l'export : en cas d'écart, tout est annulé.</p>
        <div className="mt-3"><ImportForm /></div>
      </section>
      <section className="card">
        <h2 className="font-semibold">Après l'import</h2>
        <p className="muted mt-1 text-sm">Le fichier est archivé dans le conteneur <code>imports/</code> du compte de stockage (ou <code>data/imports/</code> en local). Relancer l'import sur le même fichier ne crée aucun doublon.</p>
      </section>
    </div>
  );
}
