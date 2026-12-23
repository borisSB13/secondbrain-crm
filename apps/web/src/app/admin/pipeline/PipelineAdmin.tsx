"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PIPE_STAGES, parseAmount, type PipeSettings } from "@sbcrm/core";
import { savePipelineSettings } from "@/app/actions/pipeline";

/** Probabilités (0–100 %, stockées 0–1), objectifs annuels (k€), feuille Google, import Forecast.xlsx. */
export default function PipelineAdmin({ settings, counts }: { settings: PipeSettings; counts: Record<string, number> }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [msg, setMsg] = useState("");
  const [probs, setProbs] = useState<Record<string, string>>(Object.fromEntries(PIPE_STAGES.map((s) => [s.id, String(Math.round((settings.probabilities[s.id] ?? 0) * 100))])));
  const curYear = new Date().getFullYear();
  const yearList = [...new Set([...Object.keys(settings.objectives), String(curYear), String(curYear + 1), String(curYear + 2)])].sort();
  const [obj, setObj] = useState<Record<string, { ps: string; arr: string }>>(Object.fromEntries(yearList.map((y) => [y, { ps: settings.objectives[y]?.ps != null ? String(settings.objectives[y].ps) : "", arr: settings.objectives[y]?.arr != null ? String(settings.objectives[y].arr) : "" }])));
  const [sheetId, setSheetId] = useState(settings.sheetId);
  const [file, setFile] = useState<File | null>(null); const [importing, setImporting] = useState(false);
  const save = () => start(async () => {
    const probabilities: Record<string, number> = {};
    for (const s of PIPE_STAGES) { const n = parseAmount(probs[s.id]); if (n === null || n < 0 || n > 100) { setMsg(`Probabilité invalide pour ${s.label} (0 à 100)`); return; } probabilities[s.id] = n / 100; }
    const objectives: PipeSettings["objectives"] = {};
    for (const [y, o] of Object.entries(obj)) if (o.ps.trim() || o.arr.trim()) objectives[y] = { ps: parseAmount(o.ps), arr: parseAmount(o.arr) };
    const r = await savePipelineSettings({ probabilities, objectives, sheetId: sheetId.trim().replace(/^.*\/d\/([\w-]+).*$/, "$1") });
    setMsg(r.ok ? "Réglages enregistrés : les pondérés sont recalculés." : r.error); router.refresh();
  });
  const runImport = async () => {
    if (!file) return; setImporting(true); setMsg("");
    const fd = new FormData(); fd.append("file", file);
    try { const r = await fetch("/api/admin/pipeline/import", { method: "POST", body: fd }); const j = (await r.json()) as { ok: boolean; message?: string; error?: string }; setMsg(j.ok ? j.message ?? "Import terminé" : j.error ?? "Erreur"); if (j.ok) { setFile(null); router.refresh(); } }
    catch { setMsg("Import impossible"); }
    setImporting(false);
  };
  return (
    <div className="flex flex-col gap-4">
      <section className="card">
        <h1 className="text-xl font-semibold text-[var(--navy)]">Pipeline</h1>
        {msg && <div className="mt-2 rounded-lg border border-[var(--line)] bg-zinc-50 px-3 py-1.5 text-sm">{msg}</div>}
        <h2 className="mt-3 font-semibold">Probabilités par étape</h2>
        <p className="muted text-sm">Appliquées immédiatement à tous les montants pondérés.</p>
        <table className="mt-2 w-full max-w-md text-[12.5px]"><thead><tr><th>Étape</th><th className="text-right">Probabilité (%)</th><th className="text-right">Deals</th></tr></thead>
          <tbody>{PIPE_STAGES.map((s) => <tr key={s.id}><td><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: s.color }} />{s.id}</td><td className="text-right"><input className="ci w-20 text-right" inputMode="numeric" value={probs[s.id]} onChange={(e) => setProbs((p) => ({ ...p, [s.id]: e.target.value }))} aria-label={`Probabilité ${s.label}`} /></td><td className="muted text-right">{counts[s.id] ?? 0}</td></tr>)}</tbody></table>
        <h2 className="mt-5 font-semibold">Objectifs annuels (k€)</h2>
        <table className="mt-2 w-full max-w-md text-[12.5px]"><thead><tr><th>Année</th><th className="text-right">Objectif PS</th><th className="text-right">Objectif ARR</th></tr></thead>
          <tbody>{Object.keys(obj).sort().map((y) => <tr key={y}><td>{y}</td><td className="text-right"><input className="ci w-24 text-right" inputMode="decimal" placeholder="—" value={obj[y].ps} onChange={(e) => setObj((o) => ({ ...o, [y]: { ...o[y], ps: e.target.value } }))} aria-label={`Objectif PS ${y}`} /></td><td className="text-right"><input className="ci w-24 text-right" inputMode="decimal" placeholder="—" value={obj[y].arr} onChange={(e) => setObj((o) => ({ ...o, [y]: { ...o[y], arr: e.target.value } }))} aria-label={`Objectif ARR ${y}`} /></td></tr>)}</tbody></table>
        <button type="button" className="btn-sm mt-2" onClick={() => { const y = String(Number(Object.keys(obj).sort().at(-1) ?? curYear) + 1); setObj((o) => ({ ...o, [y]: { ps: "", arr: "" } })); }}>+ Année</button>
        <h2 className="mt-5 font-semibold">Feuille Google (export ↗ Google Sheets)</h2>
        <p className="muted text-sm">Identifiant de la feuille (partie entre <code>/d/</code> et <code>/edit</code> de l’URL) ; l’onglet « Pipeline » est créé s’il manque. L’export utilise le compte Google de la personne qui clique.</p>
        <input className="input mt-1 max-w-lg font-mono text-xs" value={sheetId} onChange={(e) => setSheetId(e.target.value)} placeholder="1AbC…" aria-label="Identifiant de la feuille Google" />
        <div className="mt-4"><button type="button" className="btn-primary" disabled={pending} onClick={save}>{pending ? "Enregistrement…" : "Enregistrer les réglages"}</button></div>
      </section>
      <section className="card">
        <h2 className="font-semibold">Import Forecast.xlsx</h2>
        <p className="muted text-sm">Onglet <b>Pipeline</b> : colonnes Deal, Owner (BL / PM), Étape, Année, Trimestre, PS, ARR, Commentaire. Onglet <b>Paramètres</b> (facultatif) : colonne B = étape ou année, C = probabilité ou objectif PS, D = objectif ARR. Un deal déjà présent (même nom, année et trimestre) est ignoré ; le compte est deviné d’après le nom du deal.</p>
        <div className="mt-2 flex flex-wrap items-center gap-2"><input type="file" accept=".xlsx,.xlsm,.xls" onChange={(e) => setFile(e.target.files?.[0] ?? null)} aria-label="Fichier Forecast.xlsx" /><button type="button" className="btn-primary" disabled={!file || importing} onClick={runImport}>{importing ? "Import…" : "Importer"}</button></div>
      </section>
    </div>
  );
}
