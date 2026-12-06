"use client";
import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { EventData } from "@/lib/queries/events";
import type { EventItem } from "@/lib/config";
import { setEventDates, createEvent } from "@/app/actions/events";
import type { ActionResult } from "@/app/actions/contacts";
import { fmtDate, colorOf } from "@/lib/format";

const MODES = [["live", "Live"], ["sum", "Résumé"], ["duel", "⚔ Duel"], ["photos", "📷 Photos"]] as const;

/** Sélecteur d'évènement, dates, modes et création d'évènement. */
export default function EventHeader({ data, events, mode, registrations }: { data: EventData | null; events: EventItem[]; mode: string; registrations: Record<string, number> }) {
  const router = useRouter(); const [, start] = useTransition();
  const [creating, setCreating] = useState(false);
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(async (p, fd) => { const r = await createEvent(p, fd); if (r.ok) { setCreating(false); router.push(`/events?ev=${encodeURIComponent(r.id ?? "")}`); } return r; }, null);
  const ev = data?.event;
  const sorted = events.slice().sort((a, b) => (b.dateFrom ?? "").localeCompare(a.dateFrom ?? "") || a.label.localeCompare(b.label, "fr"));
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-block h-3 w-3 rounded-full" style={{ background: colorOf(ev?.color) }} />
        <select className="input w-auto max-w-xs" value={ev?.id ?? ""} onChange={(e) => router.push(`/events?ev=${encodeURIComponent(e.target.value)}&mode=${mode}`)} aria-label="Évènement">
          {!ev && <option value="">—</option>}
          {sorted.map((e) => <option key={e.id} value={e.id}>{e.label}{e.dateFrom ? ` · ${fmtDate(e.dateFrom)}` : ""}{registrations[e.id] ? ` · ${registrations[e.id]} inscrits` : ""}</option>)}
        </select>
        {ev && <>
          <label className="chip relative cursor-pointer" title="Date de début">📅 {ev.dateFrom ? fmtDate(ev.dateFrom) : "Ajouter la date"}<input type="date" className="absolute inset-0 cursor-pointer opacity-0" value={ev.dateFrom ?? ""} onChange={(e) => start(async () => { await setEventDates(ev.id, e.target.value, ev.dateTo ?? ""); router.refresh(); })} aria-label="Date de début" /></label>
          <label className="chip relative cursor-pointer" title="Date de fin">→ {ev.dateTo ? fmtDate(ev.dateTo) : "fin"}<input type="date" className="absolute inset-0 cursor-pointer opacity-0" value={ev.dateTo ?? ""} min={ev.dateFrom ?? undefined} onChange={(e) => start(async () => { await setEventDates(ev.id, ev.dateFrom ?? "", e.target.value); router.refresh(); })} aria-label="Date de fin" /></label>
        </>}
        <button type="button" className="btn-sm" onClick={() => setCreating(!creating)}>+ Évènement</button>
        <span className="ml-auto inline-flex overflow-hidden rounded-md border border-zinc-300">
          {MODES.map(([v, l]) => <Link key={v} href={`/events?ev=${encodeURIComponent(ev?.id ?? "")}&mode=${v}`} className={`px-3 py-1 text-sm ${mode === v ? "bg-[var(--navy)] text-white" : "bg-white hover:bg-zinc-50"}`}>{l}</Link>)}
        </span>
      </div>
      {creating && (
        <form action={action} className="flex flex-wrap items-end gap-2 rounded-md border border-zinc-200 bg-zinc-50 p-2 text-sm">
          <label className="flex flex-col">Nom<input className="input" name="label" required placeholder="Veeva Summit 2027" /></label>
          <label className="flex flex-col">Début<input className="input" type="date" name="dateFrom" /></label>
          <label className="flex flex-col">Fin<input className="input" type="date" name="dateTo" /></label>
          <label className="flex flex-col">Couleur<select className="input" name="color"><option value="">—</option>{["s-navy", "s-grey", "s-amber", "s-green", "s-teal", "s-purple", "s-red"].map((c) => <option key={c} value={c}>{c.slice(2)}</option>)}</select></label>
          <button className="btn-primary" disabled={pending}>Créer</button>
          {state && !state.ok && <span className="text-red-700">{state.error}</span>}
        </form>
      )}
    </div>
  );
}
