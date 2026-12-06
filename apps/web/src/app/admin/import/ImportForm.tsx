"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

type Report = { expected: Record<string, number>; actual: Record<string, number>; mismatches: string[]; warnings: string[]; durationMs: number; ok: boolean };

export default function ImportForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; error?: string; report?: Report; log?: string[] } | null>(null);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true); setRes(null);
    try {
      const r = await fetch("/api/admin/import", { method: "POST", body: fd });
      setRes(await r.json());
      router.refresh();
    } catch (err) { setRes({ ok: false, error: (err as Error).message }); }
    finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <input type="file" name="file" accept=".json,application/json" required className="input w-auto" aria-label="Fichier export JSON" />
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="dryRun" value="1" /> Simulation (sans écrire)</label>
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Import en cours…" : "Importer"}</button>
      </div>
      {busy && <div className="muted text-xs">Lecture, préparation puis écriture en une transaction : une à deux minutes pour un export complet.</div>}
      {res && (
        <div className={`rounded border px-3 py-2 text-sm ${res.ok ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"}`}>
          <div className="font-medium">{res.ok ? "Import terminé" : res.error}</div>
          {res.report && (
            <table className="mt-2 text-xs"><thead><tr className="text-left text-zinc-500"><th className="pr-4">Table</th><th className="pr-4 text-right">Attendu</th><th className="text-right">En base</th></tr></thead>
              <tbody>{Object.keys(res.report.expected).map((k) => <tr key={k} className={res.report!.expected[k] !== res.report!.actual[k] ? "text-red-700" : ""}><td className="pr-4">{k}</td><td className="pr-4 text-right">{res.report!.expected[k]}</td><td className="text-right">{res.report!.actual[k] ?? "—"}</td></tr>)}</tbody></table>
          )}
          {res.report?.warnings?.length ? <details className="mt-1"><summary className="cursor-pointer text-xs">{res.report.warnings.length} avertissement(s)</summary><ul className="list-disc pl-4 text-xs">{res.report.warnings.slice(0, 50).map((w, i) => <li key={i}>{w}</li>)}</ul></details> : null}
          {res.log?.length ? <details className="mt-1"><summary className="cursor-pointer text-xs">Journal</summary><pre className="whitespace-pre-wrap text-xs">{res.log.join("\n")}</pre></details> : null}
        </div>
      )}
    </form>
  );
}
