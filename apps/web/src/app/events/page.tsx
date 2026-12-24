import { getMe } from "@/lib/me";
import { getConfig } from "@/lib/config";
import { eventData, registrationCounts, resolveEventId } from "@/lib/queries/events";
import EventHeader, { type Mode } from "./EventHeader";
import EventsView from "./EventsView";

export const dynamic = "force-dynamic";

/** Écran Events : en-tête (évènement, date, mode, progression) puis Live / Résumé / Duel. */
export default async function EventsPage({ searchParams }: { searchParams: Promise<{ ev?: string; mode?: string }> }) {
  const sp = await searchParams; const me = await getMe();
  const [cfg, regs] = await Promise.all([getConfig(), registrationCounts()]);
  const eventId = await resolveEventId(sp.ev, cfg, regs);
  const data = eventId ? await eventData(eventId, me) : null;
  const mode: Mode = sp.mode === "sum" || sp.mode === "duel" ? sp.mode : "live";
  if (!data) return (
    <div className="flex flex-col gap-4">
      <h1 className="sr-only">Events</h1>
      <section className="card"><EventHeader data={null} events={cfg.events} mode={mode} registrations={regs} /></section>
      <div className="card muted text-center text-sm"><b className="block text-[var(--ink)]">Aucun évènement</b>Crée un évènement ci-dessus ou tague des contacts.</div>
    </div>
  );
  return <EventsView data={data} initialMode={mode} registrations={regs} />;
}
