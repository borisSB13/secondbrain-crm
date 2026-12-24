"use client";
import { useEffect, useState } from "react";
import type { EventData } from "@/lib/queries/events";
import { headStats } from "@/lib/eventStats";
import { ownerName } from "@/lib/format";
import EventHeader, { type Mode } from "./EventHeader";
import EventLive from "./EventLive";
import EventSummary from "./EventSummary";
import EventDuel from "./EventDuel";

/**
 * Écran Events côté client : les données de l'évènement sont chargées une fois, le passage Live / Résumé / Duel
 * se fait sans retour serveur (l'URL est mise à jour pour le rechargement et le partage).
 */
export default function EventsView({ data, initialMode, registrations }: { data: EventData; initialMode: Mode; registrations: Record<string, number> }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  useEffect(() => { setMode(initialMode); }, [initialMode, data.event.id]); // eslint-disable-line react-hooks/set-state-in-effect -- nouvelle navigation serveur (autre évènement ou lien direct)
  const pick = (m: Mode) => {
    setMode(m);
    const u = new URL(window.location.href); u.searchParams.set("ev", data.event.id); u.searchParams.set("mode", m);
    window.history.replaceState(window.history.state, "", u.toString());
  };
  const h = headStats(data.accounts);
  const pct = (a: number, b: number) => (b ? Math.min(100, (a / b) * 100) : 0);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="sr-only">Events · {data.event.label}</h1>
      <section className="card flex flex-col gap-3">
        <EventHeader data={data} events={data.events} mode={mode} onMode={pick} registrations={registrations} />
        <div className="evprog">
          <div><b>{h.seen} / {h.total}</b> comptes vus<span className="r">{ownerName("BL")} {h.by.BL} · {ownerName("PM")} {h.by.PM}</span></div>
          <div className="bar"><i style={{ width: `${pct(h.seen, h.total)}%` }} /></div>
          <div><b>{h.kpMet} / {h.kpReg}</b> Key People vus<span className="r">{h.metN} personne{h.metN > 1 ? "s" : ""} rencontrée{h.metN > 1 ? "s" : ""} au total</span></div>
          <div className="bar"><i className="kp" style={{ width: `${pct(h.kpMet, h.kpReg)}%` }} /></div>
        </div>
      </section>
      {mode === "live" && <EventLive data={data} />}
      {mode === "sum" && <EventSummary data={data} />}
      {mode === "duel" && <EventDuel data={data} />}
    </div>
  );
}
