"use client";
import CalendarIcon from "@/components/CalendarIcon";
import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { EventData } from "@/lib/queries/events";
import type { EventItem } from "@/lib/config";
import { setEventDates, createEvent } from "@/app/actions/events";
import type { ActionResult } from "@/app/actions/contacts";
import { fmtDate, colorOf } from "@/lib/format";
import Modal from "@/components/Modal";

export type Mode = "live" | "sum" | "duel";
const MODES: [Mode, string][] = [["live", "Live"], ["sum", "Résumé"], ["duel", "⚔ Duel"]];
const short = (iso: string) => fmtDate(iso).replace(/\/(\d{2})(\d{2})$/, "/$2");

/** Sélecteur d'évènement (puce), date, modes Live / Résumé / Duel, création d'évènement. */
export default function EventHeader({ data, events, mode, onMode, registrations }: { data: EventData | null; events: EventItem[]; mode: Mode; onMode?: (m: Mode) => void; registrations: Record<string, number> }) {
  const router = useRouter(); const [, start] = useTransition();
  const [switching, startSwitch] = useTransition();
  const [creating, setCreating] = useState(false);
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(async (p, fd) => { const r = await createEvent(p, fd); if (r.ok) { setCreating(false); router.push(`/events?ev=${encodeURIComponent(r.id ?? "")}`); } return r; }, null);
  const ev = data?.event;
  const sorted = events.slice().sort((a, b) => (b.dateFrom ?? "").localeCompare(a.dateFrom ?? "") || a.label.localeCompare(b.label, "fr"));
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <label className="evpick" title="Changer d'évènement">
        <i style={{ background: colorOf(ev?.color) }} />
        <select value={ev?.id ?? ""} disabled={switching} aria-busy={switching} onChange={(e) => startSwitch(() => router.push(`/events?ev=${encodeURIComponent(e.target.value)}&mode=${mode}`))} aria-label="Évènement">
          {!ev && <option value="">—</option>}
          {sorted.map((e) => <option key={e.id} value={e.id}>{e.label}{registrations[e.id] ? ` · ${registrations[e.id]} inscrits` : ""}</option>)}
        </select>
        <span className="caret">▾</span>
      </label>
      {ev && (
        <span className="evdates">
          <label className="evdate" title="Date de début"><CalendarIcon /> {ev.dateFrom ? short(ev.dateFrom) : "date"}<input type="date" value={ev.dateFrom ?? ""} onChange={(e) => start(async () => { await setEventDates(ev.id, e.target.value, ev.dateTo ?? ""); router.refresh(); })} aria-label="Date de début" /></label>
          <label className={`evdate ${ev.dateTo ? "" : "none"}`} title="Date de fin">→ {ev.dateTo ? short(ev.dateTo) : "fin"}<input type="date" value={ev.dateTo ?? ""} min={ev.dateFrom ?? undefined} onChange={(e) => start(async () => { await setEventDates(ev.id, ev.dateFrom ?? "", e.target.value); router.refresh(); })} aria-label="Date de fin" /></label>
        </span>
      )}
      <span className="evmode" role="group" aria-label="Mode">
        {MODES.map(([v, l]) => <button key={v} type="button" className={mode === v ? "on" : ""} aria-pressed={mode === v} onClick={() => onMode?.(v)}>{l}</button>)}
      </span>
      <span className="flex-1" />
      <button type="button" className="btn-sm" onClick={() => setCreating(true)}>+ Évènement</button>
      {creating && (
        <Modal label="Nouvel évènement" title="Nouvel évènement" onClose={() => setCreating(false)} width="max-w-md">
          <form action={action} className="flex flex-col gap-3">
            <div><label className="label">Nom</label><input className="input" name="label" required placeholder="Veeva Summit 2027" autoFocus /></div>
            <div className="grid grid-cols-2 gap-3"><div><label className="label">Début</label><input className="input" type="date" name="dateFrom" /></div><div><label className="label">Fin</label><input className="input" type="date" name="dateTo" /></div></div>
            <div><label className="label">Couleur</label><select className="input" name="color"><option value="">—</option>{["s-navy", "s-grey", "s-amber", "s-green", "s-teal", "s-purple", "s-red"].map((c) => <option key={c} value={c}>{c.slice(2)}</option>)}</select></div>
            {state && !state.ok && <p className="text-sm text-[var(--red)]">{state.error}</p>}
            <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setCreating(false)}>Annuler</button><button className="btn-primary" disabled={pending}>Créer l'évènement</button></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
