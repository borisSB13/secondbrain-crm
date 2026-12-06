"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { EventData, EvPerson } from "@/lib/queries/events";
import { norm, EVENT_OUTCOMES, EVENT_OUTCOME_ORDER, EVENT_OUTCOME_RANK, type EventOutcome } from "@sbcrm/core";
import { accSeen, accSeenBy, metList, fuOf, rdvPostEvent, headStats, initialsOf, type MetEntry } from "@/lib/eventStats";
import { ownerName, fmtDate } from "@/lib/format";
import { updateEncounter } from "@/app/actions/events";
import { toggleCallList } from "@/app/actions/coldcall";
import FollowupLabel from "./FollowupLabel";
import { OC_STYLE } from "./EncounterSheet";

const DOT: Record<EventOutcome, string> = { rdv: "#2FA47C", int: "#7FD3B4", chat: "#8EA4C0", no: "#E9A3A1" };
const tm = (t?: number) => (t ? new Date(t).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const Own = ({ o }: { o?: string }) => o === "BL" || o === "PM" ? <span className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold text-white ${o === "BL" ? "bg-[var(--navy)]" : "bg-violet-600"}`} title={ownerName(o)}>{o === "BL" ? "B" : "P"}</span> : null;
const Pill = ({ k }: { k: EventOutcome }) => <span className="rounded px-1.5 text-[11px]" style={{ background: DOT[k] + "33", color: "#1a2433" }}>{EVENT_OUTCOMES[k]}</span>;

/** Mode Résumé : KPIs, résultats, sociétés rencontrées, fil du salon (evSummary + evSumB de crm.html). */
export default function EventSummary({ data }: { data: EventData }) {
  const router = useRouter(); const [, start] = useTransition();
  const E = data.event.id; const A = data.accounts;
  const met = useMemo(() => metList(A), [A]);
  const h = headStats(A);
  const [det, setDet] = useState<EventOutcome | "">(""); const [O, setO] = useState<"all" | "BL" | "PM">("all"); const [OC, setOC] = useState<EventOutcome | "all">("all"); const [q, setQ] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set()); const [edit, setEdit] = useState<string | null>(null);
  const oc = (k: EventOutcome) => met.filter((x) => x.oc === k).length;
  const regT = h.kpReg, metT = met.filter((x) => x.c.kp).length;
  const touched = A.filter(accSeen).length; const pe = rdvPostEvent(met);
  const fuAll = A.flatMap((a) => a.people.filter((p) => fuOf(p))), fuDone = fuAll.filter((p) => fuOf(p)!.done).length;
  const per = (["BL", "PM"] as const).map((o) => ({ o, acc: A.filter((a) => accSeenBy(a, o)).length, met: met.filter((x) => x.m.by === o).length, rdv: met.filter((x) => x.m.by === o && x.oc === "rdv").length, pe: rdvPostEvent(met, o) }));
  const missed = A.filter((a) => !accSeen(a)).sort((x, y) => y.people.length - x.people.length).slice(0, 12);
  const mx = Math.max(1, ...EVENT_OUTCOME_ORDER.map(oc));
  const dL = det ? met.filter((x) => x.oc === det) : [];
  // tableau par société
  const byO = met.filter((x) => O === "all" || x.m.by === O); const nq = norm(q).trim();
  const F = byO.filter((x) => (OC === "all" || x.oc === OC) && (!nq || norm(`${x.c.fn} ${x.c.ln} ${x.a.n} ${x.m.nt ?? ""}`).includes(nq)));
  const G = new Map<string, MetEntry[]>(); for (const x of F) (G.get(x.a.id) ?? G.set(x.a.id, []).get(x.a.id)!).push(x);
  const best = (xs: MetEntry[]) => xs.map((x) => x.oc).sort((p, r) => EVENT_OUTCOME_RANK[p] - EVENT_OUTCOME_RANK[r])[0];
  const stOf = (xs: MetEntry[]) => { const fus = xs.map((x) => fuOf(x.c)).filter(Boolean); const rv = fus.filter((f) => f!.rdv).length + xs.filter((x) => x.oc === "rdv").length, done = fus.filter((f) => f!.done).length; return { fus: fus.length, done, rv, next: rv ? "rdv" : fus.length > done ? "todo" : fus.length ? "done" : "" }; };
  const rowsA = [...G.keys()].sort((a, b) => EVENT_OUTCOME_RANK[best(G.get(a)!)] - EVENT_OUTCOME_RANK[best(G.get(b)!)] || G.get(b)!.length - G.get(a)!.length || G.get(a)![0].a.n.localeCompare(G.get(b)![0].a.n, "fr"));
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const Next = ({ st }: { st: ReturnType<typeof stOf> }) => st.next === "rdv" ? <span className="rounded bg-emerald-100 px-1.5 text-[11px] text-emerald-800">RDV obtenu</span> : st.next === "todo" ? <span className="rounded bg-amber-100 px-1.5 text-[11px] text-amber-900">Follow up à faire</span> : st.next === "done" ? <span className="rounded bg-zinc-100 px-1.5 text-[11px]">Relancé</span> : <span className="muted text-xs">—</span>;
  const Kpi = ({ label, children, det }: { label: string; children: React.ReactNode; det: string }) => <div className="card"><div className="label">{label}</div><div className="text-2xl font-semibold text-[var(--navy)]">{children}</div><div className="muted text-xs">{det}</div></div>;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2"><a className="btn" href={`/api/events/export?ev=${encodeURIComponent(E)}`}>Export CSV des rencontres</a><span className="muted text-xs">{per.map((p) => `${ownerName(p.o)} : ${p.acc} comptes · ${p.met} rencontres · ${p.rdv + p.pe} RDV`).join(" · ")}</span></div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Comptes touchés" det={`${h.seen} vus · ${h.total ? Math.round((touched / h.total) * 100) : 0} % des comptes présents`}>{touched} <span className="text-sm text-zinc-400">/ {h.total}</span></Kpi>
        <Kpi label="Key People rencontrés" det={`sur ${regT} Key People inscrit${regT > 1 ? "s" : ""} · ${met.length} rencontré${met.length > 1 ? "s" : ""} au total`}>{metT} <span className="text-sm text-emerald-700">{regT ? Math.round((metT / regT) * 100) : 0} %</span></Kpi>
        <Kpi label="RDV pris" det={`${met.length ? Math.round(((oc("rdv") + pe) / met.length) * 100) : 0} % des rencontres · ${oc("rdv")} sur place · ${pe} post-événement`}><span className="text-emerald-700">{oc("rdv") + pe}</span></Kpi>
        <Kpi label="Follow up faits" det={`${fuAll.length - fuDone} à faire · ${oc("int")} intéressé${oc("int") > 1 ? "s" : ""} · ${oc("no")} pas intéressé${oc("no") > 1 ? "s" : ""}`}>{fuDone} <span className="text-sm text-zinc-400">/ {fuAll.length}</span></Kpi>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="card flex flex-col gap-1.5">
          <h3 className="font-semibold">Résultats des rencontres</h3>
          {EVENT_OUTCOME_ORDER.map((k) => <button key={k} type="button" className={`grid grid-cols-[150px_1fr_70px] items-center gap-2 rounded px-1 text-left text-xs hover:bg-zinc-50 ${det === k ? "bg-zinc-50" : ""}`} onClick={() => setDet(det === k ? "" : k)} title="Voir le détail"><span><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: DOT[k] }} />{EVENT_OUTCOMES[k]} {det === k ? "▴" : "▾"}</span><span className="h-2 rounded bg-zinc-100"><span className="block h-full rounded" style={{ width: `${(oc(k) / mx) * 100}%`, background: DOT[k] }} /></span><span><b>{oc(k)}</b> <span className="muted">{met.length ? Math.round((oc(k) / met.length) * 100) : 0} %</span></span></button>)}
          {fuAll.length > 0 && <div className="mt-1 grid grid-cols-[150px_1fr_70px] items-center gap-2 border-t border-dashed border-zinc-200 pt-2 text-xs" title="Follow up transformés en RDV après l'événement"><span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-700" />RDV post-événement</span><span className="h-2 rounded bg-zinc-100"><span className="block h-full rounded bg-emerald-700" style={{ width: `${Math.round((pe / fuAll.length) * 100)}%` }} /></span><span><b>{pe}</b> <span className="muted">/ {fuAll.length} FU</span></span></div>}
          {det && <div className="mt-2 rounded-md border border-zinc-200 p-2 text-sm"><div className="muted mb-1 flex justify-between text-xs"><span>{new Set(dL.map((x) => x.a.id)).size} société{dL.length > 1 ? "s" : ""} · {dL.length} personne{dL.length > 1 ? "s" : ""}</span><button type="button" onClick={() => setDet("")}>✕</button></div>
            {[...new Set(dL.map((x) => x.a.id))].map((aid) => { const xs = dL.filter((x) => x.a.id === aid); return <div key={aid} className="mb-1"><div className="flex justify-between"><Link className="link font-medium" href={`/comptes/${aid}`}>{xs[0].a.n}</Link><span className="muted text-xs">{xs.length}</span></div>{xs.map((x) => <div key={x.c.id} className="flex items-center gap-2 py-0.5 text-xs"><Link className="hover:underline" href={`/contacts/${x.c.id}`}>{x.c.fn} {x.c.ln}</Link>{x.c.ti && <span className="muted">{x.c.ti}</span>}<Own o={x.m.by} />{x.m.nt && <span className="muted truncate">{x.m.nt}</span>}<button type="button" className={`btn-sm ml-auto ${x.c.cl ? "bg-[var(--navy)] text-white" : ""}`} onClick={() => start(async () => { await toggleCallList(x.c.id); router.refresh(); })}>☎</button></div>)}</div>; })}
          </div>}
        </section>
        <section className="card">
          <h3 className="font-semibold">Comptes présents non vus <span className="muted text-xs font-normal">· {A.length - touched}</span></h3>
          {missed.length ? <ul className="mt-1 text-sm">{missed.map((a) => <li key={a.id} className="flex justify-between border-t border-zinc-100 py-1"><Link className="hover:underline" href={`/comptes/${a.id}`}>{a.n}</Link><span className="muted text-xs">{ownerName(a.who || a.o)} · {a.people.length} inscrit{a.people.length > 1 ? "s" : ""}</span></li>)}</ul> : <div className="muted text-sm">Tous les comptes présents ont été vus.</div>}
        </section>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex overflow-hidden rounded-md border border-zinc-300 text-sm">{([["all", "Tous", met.length], ["BL", "Boris", met.filter((x) => x.m.by === "BL").length], ["PM", "Paul", met.filter((x) => x.m.by === "PM").length]] as const).map(([k, l, n]) => <button key={k} type="button" className={`px-2.5 py-1 ${O === k ? "bg-[var(--navy)] text-white" : "bg-white"}`} onClick={() => setO(k)}>{l} <span className="opacity-70">{n}</span></button>)}</span>
        <button type="button" className={`chip ${OC === "all" ? "on" : ""}`} onClick={() => setOC("all")}>Toutes <span className="opacity-70">{byO.length}</span></button>
        {EVENT_OUTCOME_ORDER.map((k) => <button key={k} type="button" className={`chip ${OC === k ? "on" : ""}`} onClick={() => setOC(k)}><i className="inline-block h-2 w-2 rounded-full" style={{ background: DOT[k] }} />{EVENT_OUTCOMES[k]} <span className="opacity-70">{byO.filter((x) => x.oc === k).length}</span></button>)}
        <input type="search" className="input ml-auto w-72" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une personne, une société, une note…" aria-label="Rechercher" />
      </div>
      <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
        <section className="card overflow-hidden p-0">
          <div className="border-b border-zinc-100 px-3 py-2 text-sm"><b>{rowsA.length} société{rowsA.length > 1 ? "s" : ""} rencontrée{rowsA.length > 1 ? "s" : ""}</b> <span className="muted">· {F.length} personne{F.length > 1 ? "s" : ""}</span></div>
          <div className="overflow-x-auto"><table className="w-full text-left text-sm">
            <thead><tr className="text-xs text-zinc-500"><th className="px-3 py-1.5 font-medium">Société</th><th className="px-3 py-1.5 font-medium">Personnes rencontrées</th><th className="px-3 py-1.5 font-medium">Meilleur résultat</th><th className="px-3 py-1.5 text-right font-medium">Follow up</th><th className="px-3 py-1.5 font-medium">Prochaine étape</th><th /></tr></thead>
            <tbody>{rowsA.map((aid) => { const xs = G.get(aid)!.slice().sort((p, r) => EVENT_OUTCOME_RANK[p.oc] - EVENT_OUTCOME_RANK[r.oc]); const st = stOf(xs); const op = open.has(aid); return <Row key={aid} aid={aid} xs={xs} st={st} op={op} />; })}{!rowsA.length && <tr><td colSpan={6} className="muted px-3 py-4 text-center">Aucune rencontre dans ce filtre</td></tr>}</tbody>
          </table></div>
        </section>
        <section className="card"><h3 className="font-semibold">Fil du salon</h3><div className="muted mb-1 text-xs">les dernières rencontres{O !== "all" ? ` de ${ownerName(O)}` : ""}</div>
          {byO.slice(0, 12).map((x) => <div key={x.c.id} className="flex items-center gap-2 border-t border-zinc-100 py-1.5 text-sm"><span className="muted w-10 text-[11px] leading-tight">{tm(x.m.at).replace(" ", "\n")}</span><i className="h-2 w-2 shrink-0 rounded-full" style={{ background: DOT[x.oc] }} /><div className="min-w-0 flex-1"><Link className="hover:underline" href={`/contacts/${x.c.id}`}>{x.c.fn} {x.c.ln}</Link><div className="muted truncate text-xs">{x.a.n} · {EVENT_OUTCOMES[x.oc]}</div></div><Own o={x.m.by} /></div>)}
          {!byO.length && <div className="muted text-sm">Aucune rencontre</div>}
        </section>
      </div>
    </div>
  );

  function Row({ aid, xs, st, op }: { aid: string; xs: MetEntry[]; st: ReturnType<typeof stOf>; op: boolean }) {
    return <>
      <tr className="cursor-pointer border-t border-zinc-100 hover:bg-zinc-50" onClick={() => toggle(aid)}>
        <td className="px-3 py-2"><b>{xs[0].a.n}</b><div className="muted text-xs">{xs.length} personne{xs.length > 1 ? "s" : ""}</div></td>
        <td className="px-3 py-2"><span className="inline-flex -space-x-1">{xs.slice(0, 6).map((x) => <span key={x.c.id} className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white bg-zinc-200 text-[10px] font-semibold" title={`${x.c.fn} ${x.c.ln}`}>{initialsOf(x.c)}</span>)}{xs.length > 6 && <span className="muted pl-2 text-xs">+{xs.length - 6}</span>}</span></td>
        <td className="px-3 py-2"><Pill k={best(xs)} /></td>
        <td className="px-3 py-2 text-right">{st.fus ? <><b>{Math.min(st.done + st.rv, st.fus)}</b><span className="muted"> / {st.fus}</span></> : <span className="muted">—</span>}</td>
        <td className="px-3 py-2"><Next st={st} /></td><td className="px-3 py-2 text-zinc-400">{op ? "▴" : "▾"}</td>
      </tr>
      {op && <tr className="border-t border-zinc-100 bg-zinc-50/60"><td colSpan={6} className="px-3 py-2">{xs.map((x) => edit === x.c.id ? <Editor key={x.c.id} x={x} /> : (
        <div key={x.c.id} className="flex gap-2 border-t border-zinc-100 py-1.5 text-sm first:border-0"><span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-[11px] font-semibold">{initialsOf(x.c)}</span>
          <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-1.5"><Link className="font-medium hover:underline" href={`/contacts/${x.c.id}`}>{x.c.fn} {x.c.ln}</Link>{x.c.ti && <span className="muted text-xs">{x.c.ti}</span>}<Pill k={x.oc} /><Own o={x.m.by} /></div>
            {x.m.nt ? <div className="mt-0.5 whitespace-pre-wrap text-xs text-zinc-700">{x.m.nt}</div> : <div className="muted text-xs italic">Pas de note</div>}
            <div className="mt-1 flex flex-wrap items-center gap-2"><FollowupLabel p={x.c} eventId={E} canAdd /><span className="muted text-[11px]">{tm(x.m.at)}{x.m.ed ? ` · modifié ${fmtDate(new Date(x.m.ed).toISOString())}` : ""}</span></div></div>
          <button type="button" className="btn-sm self-start" onClick={() => setEdit(x.c.id)} title="Modifier le résultat et la note">✎</button></div>))}</td></tr>}
    </>;
  }
  function Editor({ x }: { x: MetEntry }) {
    const [oc2, setOc2] = useState<EventOutcome>(x.oc); const [nt, setNt] = useState(x.m.nt ?? ""); const [pending, go] = useTransition();
    return <div className="rounded-md border border-zinc-200 bg-white p-2 text-sm"><div className="mb-1 font-medium">{x.c.fn} {x.c.ln} <span className="muted text-xs">{x.m.by ? `par ${ownerName(x.m.by)}` : ""}</span></div>
      <div className="flex flex-wrap gap-1">{EVENT_OUTCOME_ORDER.map((k) => <button key={k} type="button" className={`rounded-md border-2 px-2 py-1 text-xs ${OC_STYLE[k]} ${oc2 === k ? "ring-2 ring-[var(--navy)]" : ""}`} onClick={() => setOc2(k)}>{EVENT_OUTCOMES[k]}</button>)}</div>
      <textarea className="input mt-2 min-h-20" value={nt} onChange={(e) => setNt(e.target.value)} placeholder="Contenu de l'échange…" />
      <div className="mt-2 flex justify-end gap-2"><button type="button" className="btn-sm" onClick={() => setEdit(null)}>Annuler</button><button type="button" className="btn-sm bg-[var(--navy)] text-white" disabled={pending} onClick={() => go(async () => { await updateEncounter({ contactId: x.c.id, eventId: E, outcome: oc2, note: nt }); setEdit(null); router.refresh(); })}>Enregistrer</button></div></div>;
  }
}
export type { EvPerson };
