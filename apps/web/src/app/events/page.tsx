import { getMe } from "@/lib/me";
import { getConfig } from "@/lib/config";
import { eventData, registrationCounts, resolveEventId } from "@/lib/queries/events";
import { headStats } from "@/lib/eventStats";
import { ownerName } from "@/lib/format";
import EventHeader from "./EventHeader";
import EventLive from "./EventLive";
import EventSummary from "./EventSummary";
import EventDuel from "./EventDuel";
import EventPhotos from "./EventPhotos";

export const dynamic = "force-dynamic";

export default async function EventsPage({ searchParams }: { searchParams: Promise<{ ev?: string; mode?: string }> }) {
  const sp = await searchParams; const me = await getMe();
  const [cfg, regs] = await Promise.all([getConfig(), registrationCounts()]);
  const eventId = await resolveEventId(sp.ev, cfg, regs);
  const data = eventId ? await eventData(eventId, me) : null;
  const mode = ["sum", "duel", "photos"].includes(sp.mode ?? "") ? (sp.mode as "sum" | "duel" | "photos") : "live";
  if (!data) return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Events</h1>
      <EventHeader data={null} events={cfg.events} mode={mode} registrations={regs} />
      <div className="card text-center text-sm text-zinc-500"><b className="block text-zinc-700">Aucun évènement</b>Crée un évènement ci-dessus ou tague des contacts.</div>
    </div>
  );
  const h = headStats(data.accounts);
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold">Events</h1>
        <div className="muted text-sm">{data.event.label} · {h.total} compte{h.total > 1 ? "s" : ""} présent{h.total > 1 ? "s" : ""} · {h.regN} personne{h.regN > 1 ? "s" : ""} inscrite{h.regN > 1 ? "s" : ""}</div>
      </div>
      <section className="card flex flex-col gap-3">
        <EventHeader data={data} events={data.events} mode={mode} registrations={regs} />
        <div className="grid gap-2 md:grid-cols-2">
          <div><div className="flex justify-between text-sm"><span><b className="text-[var(--navy)]">{h.seen} / {h.total}</b> comptes vus</span><span className="muted">{ownerName("BL")} {h.by.BL} · {ownerName("PM")} {h.by.PM}</span></div><div className="h-2 overflow-hidden rounded bg-zinc-100"><span className="block h-full bg-[var(--navy)]" style={{ width: `${h.total ? (h.seen / h.total) * 100 : 0}%` }} /></div></div>
          <div><div className="flex justify-between text-sm"><span><b className="text-[var(--navy)]">{h.kpMet} / {h.kpReg}</b> Key People vus</span><span className="muted">{h.metN} personne{h.metN > 1 ? "s" : ""} rencontrée{h.metN > 1 ? "s" : ""} au total</span></div><div className="h-2 overflow-hidden rounded bg-zinc-100"><span className="block h-full bg-emerald-500" style={{ width: `${h.kpReg ? (h.kpMet / h.kpReg) * 100 : 0}%` }} /></div></div>
        </div>
      </section>
      {mode === "live" && <EventLive data={data} />}
      {mode === "sum" && <EventSummary data={data} />}
      {mode === "duel" && <EventDuel data={data} />}
      {mode === "photos" && <EventPhotos data={data} />}
    </div>
  );
}
