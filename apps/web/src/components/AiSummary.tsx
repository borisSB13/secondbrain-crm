"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { generateSummary, type SummaryKind, type SummaryRecord } from "@/app/actions/ai";
import { fmtDate, ownerName } from "@/lib/format";

/** Rendu des sections d'une synthèse IA (partagé avec la fenêtre « Brief » des Events). */
export function AiSections({ sections }: { sections: { title: string; bullets: string[] }[] }) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {sections.filter((s) => !/^synth/i.test(s.title)).map((s, i) => (
        <div key={i}><div className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">{s.title}</div><ul className="list-disc pl-4 text-sm text-zinc-700">{s.bullets.map((b, k) => <li key={k}>{b}</li>)}</ul></div>
      ))}
    </div>
  );
}

export function AiFooter({ r }: { r: SummaryRecord }) {
  const d = new Date(r.generatedAt);
  return <div className="mt-2 text-xs text-zinc-400">Généré le {fmtDate(d)} à {d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}{r.generatedBy ? ` par ${ownerName(r.generatedBy)}` : ""} · {r.content.meta?.n ?? 0} interaction{(r.content.meta?.n ?? 0) > 1 ? "s" : ""} · {r.content.meta?.nn ?? 0} note{(r.content.meta?.nn ?? 0) > 1 ? "s" : ""} Notion</div>;
}

/**
 * Bloc « Résumé IA » d'une fiche contact ou compte : génération / mise à jour, fraîcheur,
 * sections repliables. `enabled` = fournisseur IA configuré (sinon seul l'existant s'affiche).
 */
export default function AiSummary({ kind, entityId, title, record, newSince, enabled, hint, onChange }: { kind: SummaryKind; entityId: string; title: string; record: SummaryRecord | null; newSince: number; enabled: boolean; hint: string; onChange?: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  if (!enabled && !record) return null;
  const gen = () => start(async () => {
    setError("");
    const r = await generateSummary(kind, entityId);
    if (!r.ok) setError(r.error); else { router.refresh(); onChange?.(); }
  });
  return (
    <section className="card border-violet-100 bg-violet-50/30" aria-label={title}>
      <div className="flex flex-wrap items-center gap-2">
        {record && <button type="button" className="text-xs text-zinc-400" onClick={() => setOpen(!open)} aria-expanded={open} title={open ? "Replier" : "Afficher"}>{open ? "▾" : "▸"}</button>}
        <h2 className="font-semibold"><span className="text-violet-600">✦</span> {title}</h2>
        {record && !pending && (newSince > 0
          ? <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-800">{newSince} nouveauté{newSince > 1 ? "s" : ""} depuis le {fmtDate(new Date(record.generatedAt))}</span>
          : <span className="rounded bg-emerald-100 px-1.5 text-xs text-emerald-800">à jour</span>)}
        <span className="flex-1" />
        {enabled && <button type="button" className="btn-sm" onClick={gen} disabled={pending}>{pending ? "Génération…" : record ? "↻ Mettre à jour" : "✦ Générer le résumé"}</button>}
      </div>
      {pending && <div className="muted mt-2 text-xs">Lecture des interactions et des notes Notion, puis rédaction du résumé…</div>}
      {!record && !pending && <div className="muted mt-1 text-xs">{hint}</div>}
      {record && open && !pending && <div className="mt-3"><AiSections sections={record.content.sections} /><AiFooter r={record} /></div>}
      {error && <div className="mt-2 rounded border border-red-200 bg-red-50 px-2 py-1 text-sm text-red-700">{error}</div>}
    </section>
  );
}
