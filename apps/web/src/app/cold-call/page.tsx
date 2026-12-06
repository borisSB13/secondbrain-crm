import Link from "next/link";
import { getMe } from "@/lib/me";
import { callList, weekStats, callStats, getCallSettings } from "@/lib/queries/coldcall";
import { ownerName } from "@/lib/format";
import CallList from "./CallList";
import CallSession from "./CallSession";
import CallStatsCard from "./CallStatsCard";
import CallSettingsForm from "./CallSettingsForm";

export const dynamic = "force-dynamic";

export default async function ColdCallPage({ searchParams }: { searchParams: Promise<{ liste?: string; periode?: string }> }) {
  const sp = await searchParams; const me = await getMe();
  const who = sp.liste === "PM" || sp.liste === "BL" ? sp.liste : me;
  const period = ["7", "30", "90", "all"].includes(sp.periode ?? "") ? sp.periode! : "30";
  const [rows, ws, otherCount, stats, settings] = await Promise.all([callList(who), weekStats(who), callList(who === "BL" ? "PM" : "BL").then((l) => l.length), callStats(period, who), getCallSettings()]);
  const late = rows.filter((r) => r.due === "late" || r.due === "today"), later = rows.filter((r) => r.due === "later"), nodate = rows.filter((r) => r.due === "none");
  const startable = [...late, ...nodate];
  const other = who === "BL" ? "PM" : "BL";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{who === me ? "Ma liste de cold call" : `Liste de cold call de ${ownerName(who)}`}</h1>
          <div className="muted text-sm">{rows.length} contact{rows.length > 1 ? "s" : ""} · triés par urgence</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="muted text-xs">Liste de</span>
          <span className="inline-flex overflow-hidden rounded-md border border-zinc-300">
            {[who, other].sort().map((o) => <Link key={o} href={`/cold-call?liste=${o}&periode=${period}`} className={`px-3 py-1 text-sm ${o === who ? "bg-[var(--navy)] text-white" : "bg-white hover:bg-zinc-50"}`}>{ownerName(o)}{o === me ? " (moi)" : ""} <span className="opacity-70">{o === who ? rows.length : otherCount}</span></Link>)}
          </span>
          <a className="btn" href={`/api/cold-call/export?liste=${who}`}>Export CSV</a>
          <button className="btn" disabled title="Disponible à l'étape (e) : export vers Google Sheets / Contacts (libellé « Prospection »)">Google Sheets / Contacts</button>
          <CallSession items={startable} enabled={who === me && startable.length > 0} settings={settings} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="À appeler" value={rows.length} det={`${nodate.length} sans date · ${later.length} planifiés plus tard`} accent />
        <Kpi label="En retard ou aujourd'hui" value={late.length} det={`${late.filter((r) => r.due === "late").length} en retard`} warn={late.some((r) => r.due === "late")} />
        <Kpi label="Appels sur 7 jours" value={ws.calls} det={`loggués par ${ownerName(who)}`} />
        <Kpi label="RDV obtenus sur 7 jours" value={ws.rdv} det={`${ws.calls ? Math.round((ws.rdv / ws.calls) * 100) : 0} % des appels`} />
      </div>
      <section className="card p-0">
        {rows.length ? <CallList owner={who} late={late} nodate={nodate} later={later} /> : (
          <div className="p-6 text-center text-sm text-zinc-500"><b className="block text-zinc-700">{who === me ? "Ta" : "Sa"} liste d'appels est vide</b>Dans Contacts ou sur une fiche compte, clique sur l'icône ☎ d'un contact pour l'ajouter ici.</div>
        )}
      </section>
      <CallStatsCard stats={stats} who={who} />
      <CallSettingsForm settings={settings} />
    </div>
  );
}

function Kpi({ label, value, det, accent, warn }: { label: string; value: number; det: string; accent?: boolean; warn?: boolean }) {
  return (
    <div className={`card ${accent ? "border-[var(--navy)]" : ""} ${warn ? "border-red-300 bg-red-50" : ""}`}>
      <div className="label">{label}</div><div className={`text-2xl font-semibold ${warn ? "text-red-700" : "text-[var(--navy)]"}`}>{value}</div><div className="muted text-xs">{det}</div>
    </div>
  );
}
