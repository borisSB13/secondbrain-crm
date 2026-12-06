import Link from "next/link";

export default function Page() {
  return (
    <div className="card">
      <h1 className="text-xl font-semibold">Admin</h1>
      <p className="muted mt-2">Listes de valeurs, alias, import CSV, fusions et annulation arrivent à l'étape (e) du brief.</p>
      <ul className="mt-3 list-disc pl-5 text-sm"><li><Link className="link" href="/admin/import">Import d'un export JSON de l'ancienne app</Link></li><li><Link className="link" href="/admin/ia">IA : fournisseur, modèles et journal des appels</Link></li></ul>
    </div>
  );
}
