import Link from "next/link";
import type { CallStats } from "@/lib/queries/coldcall";
import { ownerName, fmtDate } from "@/lib/format";

const OC: Record<string, [string, string]> = { rdv: ["RDV fixé", "#2FA47C"], disc: ["Discussion (sans RDV)", "#8EA4C0"], int: ["Intéressé", "#7FD3B4"], cb: ["Rappel demandé", "#183455"], nr: ["Messagerie / pas de réponse", "#E8A33D"], no: ["Pas intéressé", "#E9A3A1"], bad: ["Mauvais numéro", "#D9534F"], "": ["Non renseigné", "#D5DCE5"] };
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "–");

/** Statistiques des appels (coldCallCard de crm.html, affichée dans le Dashboard de l'ancienne app). */
export default function CallStatsCard({ stats: s, who }: { stats: CallStats; who: string }) {
  const seg = <span className="inline-flex overflow-hidden rounded-md border border-zinc-300 text-xs">{([["7", "7 j"], ["30", "30 j"], ["90", "90 j"], ["all", "Tout"]] as const).map(([v, l]) => <Link key={v} href={`/cold-call?liste=${who}&periode=${v}`} className={`px-2 py-1 ${s.period === v ? "bg-[var(--navy)] text-white" : "bg-white"}`}>{l}</Link>)}</span>;
  if (!s.n) return <section className="card"><h2 className="flex items-center justify-between font-semibold">Statistiques cold call {seg}</h2><p className="muted mt-2 text-sm">Aucun appel loggué sur la période. {s.flagged ? `${s.flagged} contact${s.flagged > 1 ? "s" : ""} en liste de cold call.` : ""}</p></section>;
  const mx = Math.max(...s.outcomes.map((r) => r.n)), wmax = Math.max(1, ...s.weeks.map((w) => w.n)), rdv = s.rdv1 + s.rdv2;
  return (
    <section className="card">
      <h2 className="flex items-center justify-between font-semibold">Statistiques cold call <span className="muted text-xs font-normal">{s.period === "all" ? "depuis le début" : `sur les ${s.period} derniers jours`}</span>{seg}</h2>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <div><div className="label">Appels passés</div><div className="text-2xl font-semibold text-[var(--navy)]">{s.n}</div><div className="muted text-xs">{s.contacts} contact{s.contacts > 1 ? "s" : ""} appelé{s.contacts > 1 ? "s" : ""}</div></div>
        <div><div className="label">Taux de joignabilité</div><div className="text-2xl font-semibold">{pct(s.reached, s.known)}</div><div className="muted text-xs">{s.reached} appel{s.reached > 1 ? "s" : ""} abouti{s.reached > 1 ? "s" : ""}</div></div>
        <div><div className="label">RDV obtenus</div><div className="text-2xl font-semibold text-emerald-700">{rdv}</div><div className="muted text-xs">{s.rdv1} au téléphone · {s.rdv2} en 2 temps · {pct(rdv, s.n)} des appels</div></div>
        <div><div className="label">Par personne</div>{s.who.map((w) => <div key={w.o} className="text-sm"><b>{ownerName(w.o)}</b> · {w.n} appels · {w.r} aboutis · {w.d} RDV</div>)}</div>
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-1">
          {s.outcomes.map((r) => <div key={r.k} className="grid grid-cols-[180px_1fr_80px] items-center gap-2 text-xs"><span className="truncate"><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: OC[r.k]?.[1] }} />{OC[r.k]?.[0] ?? r.k}</span><span className="h-2 rounded bg-zinc-100"><span className="block h-full rounded" style={{ width: `${(r.n / mx) * 100}%`, background: OC[r.k]?.[1] }} /></span><span><b>{r.n}</b> <span className="muted">{pct(r.n, s.n)}</span></span></div>)}
        </div>
        <div className="flex h-28 items-end gap-1" title="Appels par semaine (8 semaines), en vert les RDV">
          {s.weeks.map((w) => <div key={w.w} className="flex flex-1 flex-col items-center gap-0.5 text-[10px] text-zinc-500"><span>{w.n || ""}{w.r ? <span className="text-emerald-700"> · {w.r}</span> : ""}</span><div className="flex w-full flex-col justify-end overflow-hidden rounded-t bg-zinc-100" style={{ height: `${(w.n / wmax) * 70}px` }}><span className="bg-emerald-500" style={{ height: `${w.n ? (w.r / w.n) * 100 : 0}%` }} /><span className="flex-1 bg-[#8EA4C0]" /></div><span>{fmtDate(w.w).slice(0, 5)}</span></div>)}
        </div>
      </div>
    </section>
  );
}
