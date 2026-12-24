"use client";
import Link from "next/link";
import { useState } from "react";
import type { CampaignRow } from "@/lib/outreach/queries";
import { fmtDate } from "@/lib/format";

export const STATUS_LABEL: Record<string, [string, string]> = { draft: ["Brouillon · à lancer", "pill-warn"], scheduled: ["Programmée", "pill-navy"], running: ["En cours", "pill-ok"], paused: ["En pause", "pill-warn"], done: ["Terminée", ""] };

/** Liste des campaigns : expéditeur, source, prospects, progression, réponses, statut. */
export default function CampaignsList({ rows }: { rows: CampaignRow[] }) {
  const [f, setF] = useState<"all" | "active" | "done">("all");
  const shown = rows.filter((r) => f === "all" || (f === "active" ? r.status !== "done" : r.status === "done"));
  return (
    <section className="card">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <p className="muted max-w-3xl text-sm">Chaque campaign part d&apos;un template dont tu ajustes les étapes, et de contacts du CRM choisis par critères ou un par un. Modifier un template ne change pas les campaigns existantes.</p>
        <span className="flex-1" /><span className="seg">{([["all", "Toutes"], ["active", "Actives"], ["done", "Terminées"]] as const).map(([v, l]) => <button key={v} type="button" className={f === v ? "on" : ""} onClick={() => setF(v)}>{l}</button>)}</span>
      </div>
      <div className="overflow-x-auto rounded-[10px] border border-[var(--line)]">
        <table className="w-full border-collapse text-sm">
          <thead><tr><th className="px-3 py-2.5">Campaign</th><th className="px-3 py-2.5">Envoyé depuis</th><th className="px-3 py-2.5">Prospects du CRM</th><th className="px-3 py-2.5">Prospects</th><th className="w-[230px] px-3 py-2.5">Progression</th><th className="px-3 py-2.5">Réponses</th><th className="px-3 py-2.5">Statut</th></tr></thead>
          <tbody>
            {shown.map((c) => { const [l, cls] = STATUS_LABEL[c.status] ?? [c.status, ""]; return (
              <tr key={c.id}>
                <td className="px-3 py-2.5"><Link className="font-semibold text-[var(--navy)] hover:underline" href={`/outreach/campaigns/${c.id}`}>{c.name}</Link><div className="muted text-xs">Template « {c.templateName} »</div></td>
                <td className="px-3 py-2.5">{c.senderLabel}</td>
                <td className="max-w-[300px] px-3 py-2.5"><div className="truncate" title={c.sourceLabel}>{c.sourceLabel}</div><div className="muted text-xs">le {fmtDate(c.createdAt)}</div></td>
                <td className="px-3 py-2.5">{c.n}</td>
                <td className="px-3 py-2.5"><div className="oprog"><i style={{ width: `${c.pct}%` }} /></div><div className="muted mt-1 text-xs">{c.status === "draft" ? `${c.n} à lancer` : `étape ${Math.min(c.stepReached + 1, c.stepsTotal)}/${c.stepsTotal} · ${c.active} en cours · ${c.done + c.replied + c.stopped} terminés`}</div></td>
                <td className="px-3 py-2.5"><b>{c.replied}</b>{c.n ? <span className="muted text-xs"> ({Math.round((c.replied / c.n) * 100)} %)</span> : null}</td>
                <td className="px-3 py-2.5"><span className={`pill ${cls || "bg-[#eef1f5] text-[var(--muted)]"}`}>{l}{c.status === "scheduled" && c.startDate ? ` · ${fmtDate(c.startDate)}` : ""}</span></td>
              </tr>
            ); })}
            {!shown.length && <tr><td colSpan={7} className="muted px-3 py-6 text-center">Aucune campaign pour l&apos;instant. Clique sur « + Nouvelle campaign » pour choisir des contacts du CRM.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
