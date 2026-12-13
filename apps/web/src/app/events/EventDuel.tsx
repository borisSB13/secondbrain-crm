import type { EventData } from "@/lib/queries/events";
import { EVENT_OUTCOMES } from "@sbcrm/core";
import { accSeenBy, metList, fuOf, rdvPostEvent, metDate } from "@/lib/eventStats";
import { ownerName, fmtDate } from "@/lib/format";

/** ⚔ Duel Boris vs Paul (evDuel de crm.html) : conversations, comptes, Key People, RDV, par catégorie et par jour. */
export default function EventDuel({ data }: { data: EventData }) {
  const A = data.accounts; const met = metList(A);
  const by = (o: string) => met.filter((x) => x.m.by === o);
  const st = (o: string) => { const M = by(o); return {
    conv: M.length, acc: A.filter((a) => accSeenBy(a, o)).length, accT: new Set(M.map((x) => x.a.id)).size, tgt: M.filter((x) => x.c.kp).length,
    rdv: M.filter((x) => x.oc === "rdv").length + rdvPostEvent(met, o), int: M.filter((x) => x.oc === "int").length, chat: M.filter((x) => x.oc === "chat").length, no: M.filter((x) => x.oc === "no").length,
    fuDone: M.filter((x) => fuOf(x.c)?.done).length }; };
  const S = { BL: st("BL"), PM: st("PM") };
  type K = keyof typeof S.BL;
  const metrics: [string, K, string?][] = [["Conversations", "conv"], ["Comptes vus", "acc"], ["Sociétés rencontrées", "accT"], ["Key People", "tgt", "CE · Digital · IT · Sales ops"], ["RDV pris", "rdv", "sur place + post-événement"], ["Intéressés", "int"], ["Simples échanges", "chat"], ["Pas intéressés", "no"], ["Follow up faits", "fuDone"]];
  const pts = { BL: 0, PM: 0 }; for (const k of ["conv", "accT", "tgt", "rdv", "int", "fuDone"] as K[]) { if (S.BL[k] > S.PM[k]) pts.BL++; else if (S.PM[k] > S.BL[k]) pts.PM++; }
  const lead = pts.BL === pts.PM ? "Égalité" : `${pts.BL > pts.PM ? ownerName("BL") : ownerName("PM")} mène`;
  const cats = new Map<string, { BL: number; PM: number }>(); for (const x of met) { const k = x.c.jcl || "Sans catégorie"; const v = cats.get(k) ?? { BL: 0, PM: 0 }; if (x.m.by === "BL" || x.m.by === "PM") v[x.m.by]++; cats.set(k, v); }
  const days = new Map<string, { BL: number; PM: number }>(); for (const x of met) { const d = metDate(x.m); if (!d) continue; const v = days.get(d) ?? { BL: 0, PM: 0 }; if (x.m.by === "BL" || x.m.by === "PM") v[x.m.by]++; days.set(d, v); }
  const Row = ({ l, a, b, hint }: { l: string; a: number; b: number; hint?: string }) => { const t = a + b, pa = t ? (a / t) * 100 : 50; return (
    <div className="grid grid-cols-[60px_1fr_60px] items-center gap-3 py-1">
      <div className={`text-right text-lg font-semibold ${a > b ? "text-[var(--navy)]" : "text-[var(--muted)] opacity-60"}`}>{a}</div>
      <div><div className="text-center text-xs">{l}{hint && <span className="muted"> {hint}</span>}</div><div className="flex h-2 overflow-hidden rounded bg-[var(--line)]"><span className="bg-[var(--navy)]" style={{ width: `${pa}%` }} /><span className="bg-[var(--purple)]" style={{ width: `${100 - pa}%` }} /></div></div>
      <div className={`text-lg font-semibold ${b > a ? "text-[var(--purple)]" : "text-[var(--muted)] opacity-60"}`}>{b}</div>
    </div>); };
  return (
    <div className="flex flex-col gap-4">
      <section className="card">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div className="flex items-center gap-2 text-lg font-semibold text-[var(--navy)]"><span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--navy)] text-sm text-white">B</span>{ownerName("BL")}<b className="ml-auto text-3xl">{pts.BL}</b></div>
          <div className="text-center"><div className="font-semibold">{lead}</div><div className="muted text-[11px]">manches gagnées sur 6 : conversations, sociétés, Key People, RDV, intéressés, follow up</div></div>
          <div className="flex items-center gap-2 text-lg font-semibold text-[var(--purple)]"><b className="mr-auto text-3xl">{pts.PM}</b>{ownerName("PM")}<span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--purple)] text-sm text-white">P</span></div>
        </div>
        <div className="label mt-4">Score</div>
        {metrics.map(([l, k, h]) => <Row key={k} l={l} a={S.BL[k]} b={S.PM[k]} hint={h} />)}
      </section>
      <section className="card"><div className="label">Conversations par catégorie</div>{[...cats.entries()].sort((a, b) => (b[1].BL + b[1].PM) - (a[1].BL + a[1].PM)).map(([k, v]) => <Row key={k} l={k} a={v.BL} b={v.PM} />)}{!cats.size && <div className="muted text-sm">Aucune rencontre</div>}</section>
      {days.size > 0 && <section className="card"><div className="label">Conversations par jour</div>{[...days.keys()].sort().map((d) => <Row key={d} l={fmtDate(d)} a={days.get(d)!.BL} b={days.get(d)!.PM} />)}</section>}
      <p className="muted text-xs">Résultats : {Object.values(EVENT_OUTCOMES).join(" · ")}. Pas de notes détaillées dans le duel.</p>
    </div>
  );
}
