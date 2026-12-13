"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { fmtDate, ownerName } from "@/lib/format";
import { appendGranolaMeeting, attachGranolaMeeting, skipGranolaMeeting } from "@/app/actions/integrations";
import type { Proposal } from "@/lib/admin/granola";

/** Bandeau « résumé Granola à ajouter » : une réunion Granola a été reconnue sur ce compte un jour où une note existait déjà. */
export default function GranolaProposals({ accountId, items }: { accountId: string; items: Proposal[] }) {
  const router = useRouter(); const [busy, start] = useTransition(); const [msg, setMsg] = useState("");
  if (!items.length) return null;
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) => start(async () => { const r = await fn(); setMsg(r.ok ? "" : r.error ?? "Erreur"); router.refresh(); });
  return (
    <section className="card granprop" aria-label="Résumés Granola à traiter">
      {items.map((p) => (
        <div key={p.id} className="row">
          <span className="pill pill-purple">Granola</span>
          <div className="min-w-0 flex-1 text-[13px]">
            <b>{p.title || "Réunion Granola"}</b> du {fmtDate(p.date)}{p.by ? ` (${ownerName(p.by)})` : ""} : une note existe déjà ce jour-là, <i>{p.ixTitle || p.ixType || "interaction"}</i>. Ajouter le résumé Granola à cette note ?
            {p.emails.length > 0 && <div className="muted text-xs">Participants : {p.emails.slice(0, 4).join(", ")}{p.emails.length > 4 ? "…" : ""}</div>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className="btn-sm btn-primary" disabled={busy} onClick={() => run(() => appendGranolaMeeting(p.id))}>Ajouter à la note</button>
            <button type="button" className="btn-sm" disabled={busy} onClick={() => run(() => attachGranolaMeeting(p.id, accountId))}>Créer un RDV séparé</button>
            <button type="button" className="btn-sm" disabled={busy} onClick={() => run(() => skipGranolaMeeting(p.id))} title="Ignorer cette réunion">Ignorer</button>
          </div>
        </div>
      ))}
      {msg && <div className="text-sm text-[var(--red)]">{msg}</div>}
    </section>
  );
}
