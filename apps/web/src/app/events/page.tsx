import { getMe } from "@/lib/me";
import { getConfig } from "@/lib/config";
import { eventData, registrationCounts, resolveEventId } from "@/lib/queries/events";
import { headStats } from "@/lib/eventStats";
import { ownerName } from "@/lib/format";
import EventHeader from "./EventHeader";
import EventLive from "./EventLive";
import EventSummary from "./EventSummary";
import EventDuel from "./EventDuel";

export const dynamic = "force-dynamic";

/** Écran Events : en-tête (évènement, date, mode, progression) puis Live / Résumé / Duel. */
export default async function EventsPage({ searchParams }: { searchParams: Promise<{ ev?: string; mode?: string }> }) {
  const sp = await searchParams; const me = await getMe();
  const [cfg, regs] = await Promise.all([getConfig(), registrationCounts()]);
  const eventId = await resolveEventId(sp.ev, cfg, regs);
  const data = eventId ? await eventData(eventId, me) : null;
  const mode = ["sum", "duel"].includes(sp.mode ?? "") ? (sp.mode as "sum" | "duel") : "live";
  if (!data) return (
    <div className="flex flex-col gap-4">
      <h1 className="sr-only">Events</h1>
      <section className="card"><EventHeader data={null} events={cfg.events} mode={mode} registrations={regs} /></section>
      <div className="card muted text-center text-sm"><b className="block text-[var(--ink)]">Aucun évènement</b>Crée un évènement ci-dessus ou tague des contacts.</div>
    </div>
  );
  const h = headStats(data.accounts);
  const pct = (a: number, b: number) => (b ? Math.min(100, (a / b) * 100) : 0);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="sr-only">Events · {data.event.label}</h1>
      <section className="card flex flex-col gap-3">
        <EventHeader data={data} events={data.events} mode={mode} registrations={regs} />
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
