"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { EventData, EvPerson } from "@/lib/queries/events";
import { norm, EVENT_OUTCOMES, EVENT_OUTCOME_ORDER, EVENT_OUTCOME_RANK, type EventOutcome } from "@sbcrm/core";
import { accSeen, accSeenBy, metList, fuOf, rdvPostEvent, headStats, initialsOf, type MetEntry } from "@/lib/eventStats";
import { ownerName, fmtDate } from "@/lib/format";
import { updateEncounter, addFollowupsToCallList } from "@/app/actions/events";
import FollowupLabel from "./FollowupLabel";
import { useMobile } from "@/lib/useMobile";
import { OC_STYLE } from "./EncounterSheet";

export const DOT: Record<EventOutcome, string> = { rdv: "#2FA47C", int: "#7FD3B4", chat: "#8EA4C0", no: "#E9A3A1" };
const OC_PILL: Record<EventOutcome, string> = { rdv: "pill-ok", int: "pill-ok", chat: "pill-navy", no: "pill-red" };
const tm = (t?: number) => (t ? new Date(t).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
export const Own = ({ o }: { o?: string }) => o === "BL" || o === "PM" ? <span className={`ownav ${o === "BL" ? "bl" : "pm"}`} title={ownerName(o)}>{o === "BL" ? "B" : "P"}</span> : null;
const Pill = ({ k }: { k: EventOutcome }) => <span className={`pill ${OC_PILL[k]} ${k === "rdv" ? "!bg-[var(--green)] !text-[var(--navy)] font-semibold" : ""}`}>{EVENT_OUTCOMES[k]}</span>;

/** Mode Résumé : KPIs, filtres, sociétés rencontrées, fil du salon (evSummary + evSumB de crm.html). */
export default function EventSummary({ data }: { data: EventData }) {
  const router = useRouter(); const [, start] = useTransition();
  const mobile = useMobile();
  const E = data.event.id; const A = data.accounts;
  const met = useMemo(() => metList(A), [A]);
  const h = headStats(A);
  const [O, setO] = useState<"all" | "BL" | "PM">("all"); const [OC, setOC] = useState<EventOutcome | "all">("all"); const [q, setQ] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set()); const [edit, setEdit] = useState<string | null>(null); const [toast, setToast] = useState("");
  const oc = (k: EventOutcome) => met.filter((x) => x.oc === k).length;
  const regT = h.kpReg, metT = met.filter((x) => x.c.kp).length;
  const touched = A.filter(accSeen).length; const pe = rdvPostEvent(met);
  const fuAll = A.flatMap((a) => a.people.filter((p) => fuOf(p))), fuDone = fuAll.filter((p) => fuOf(p)!.done).length;
  const byO = met.filter((x) => O === "all" || x.m.by === O); const nq = norm(q).trim();
  const F = byO.filter((x) => (OC === "all" || x.oc === OC) && (!nq || norm(`${x.c.fn} ${x.c.ln} ${x.a.n} ${x.m.nt ?? ""}`).includes(nq)));
  const G = new Map<string, MetEntry[]>(); for (const x of F) (G.get(x.a.id) ?? G.set(x.a.id, []).get(x.a.id)!).push(x);
  const best = (xs: MetEntry[]) => xs.map((x) => x.oc).sort((p, r) => EVENT_OUTCOME_RANK[p] - EVENT_OUTCOME_RANK[r])[0];
  const stOf = (xs: MetEntry[]) => { const fus = xs.map((x) => fuOf(x.c)).filter(Boolean); const rv = fus.filter((f) => f!.rdv).length + xs.filter((x) => x.oc === "rdv").length, done = fus.filter((f) => f!.done).length; return { fus: fus.length, done, rv, next: rv ? "rdv" : fus.length > done ? "todo" : fus.length ? "done" : "" }; };
  const rowsA = [...G.keys()].sort((a, b) => EVENT_OUTCOME_RANK[best(G.get(a)!)] - EVENT_OUTCOME_RANK[best(G.get(b)!)] || G.get(b)!.length - G.get(a)!.length || G.get(a)![0].a.n.localeCompare(G.get(b)![0].a.n, "fr"));
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(""), 3000); };
  const Next = ({ st }: { st: ReturnType<typeof stOf> }) => st.next === "rdv" ? <span className="pill pill-ok font-semibold">RDV obtenu</span> : st.next === "todo" ? <span className="pill pill-warn">Follow up à faire</span> : st.next === "done" ? <span className="pill bg-[#eef1f5] text-[var(--muted)]">Relancé</span> : <span className="muted text-xs">—</span>;
  const acc = (o: "BL" | "PM") => A.filter((a) => accSeenBy(a, o)).length;
  const detail = (xs: MetEntry[]) => xs.map((x) => edit === x.c.id ? <Editor key={x.c.id} x={x} /> : (
    <div key={x.c.id} className="flex gap-2.5 border-t border-[var(--line)] py-2 text-sm first:border-0"><span className="avtiny lg">{initialsOf(x.c)}</span>
      <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-1.5"><Link className="font-medium text-[var(--navy)] hover:underline" href={`/contacts/${x.c.id}`}>{x.c.fn} {x.c.ln}</Link>{x.c.ti && <span className="muted text-xs">{x.c.ti}</span>}<Pill k={x.oc} /><Own o={x.m.by} /></div>
        {x.m.nt ? <div className="mt-0.5 whitespace-pre-wrap text-xs text-[var(--ink)]">{x.m.nt}</div> : <div className="muted text-xs italic">Pas de note</div>}
        <div className="mt-1 flex flex-wrap items-center gap-2"><FollowupLabel p={x.c} eventId={E} canAdd /><span className="muted text-[11px]">{tm(x.m.at)}{x.m.ed ? ` · modifié ${fmtDate(new Date(x.m.ed).toISOString())}` : ""}</span></div></div>
      <button type="button" className="btn-sm self-start" onClick={() => setEdit(x.c.id)} title="Modifier le résultat et la note">✎</button></div>));
  if (mobile) return (
    <div className="flex flex-col gap-3">
      <div className="sumtiles">
        {/* comptes et Key People vus sont déjà dans l’en-tête de l’évènement : on ne garde que l’essentiel */}
        <div className="tile"><div className="lab">RDV pris</div><div className="val text-[var(--green-dark)]">{oc("rdv") + pe}</div></div>
        <div className="tile"><div className="lab">Follow up faits</div><div className="val">{fuDone} <small>/ {fuAll.length}</small></div></div>
      </div>
      <div className="flex items-center gap-2">
        <span className="seg sm" role="group" aria-label="Par utilisateur">{([["all", "Tous"], ["BL", "Boris"], ["PM", "Paul"]] as const).map(([k, l]) => <button key={k} type="button" className={O === k ? "on" : ""} aria-pressed={O === k} onClick={() => setO(k)}>{l}</button>)}</span>
        <select className="input flex-1" value={OC} onChange={(e) => setOC(e.target.value as EventOutcome | "all")} aria-label="Résultat"><option value="all">Tous les résultats · {byO.length}</option>{EVENT_OUTCOME_ORDER.map((k) => <option key={k} value={k}>{EVENT_OUTCOMES[k]} · {byO.filter((x) => x.oc === k).length}</option>)}</select>
      </div>
      <input type="search" className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Personne, société, note…" aria-label="Rechercher" />
      <div className="flex items-center gap-2 px-1 text-[12.5px] text-[var(--muted)]"><b className="text-[var(--navy)]">{rowsA.length} société{rowsA.length > 1 ? "s" : ""}</b>· {F.length} personne{F.length > 1 ? "s" : ""}<span className="flex-1" />{toast && <span className="text-[var(--green-dark)]">{toast}</span>}</div>
      {rowsA.map((aid) => { const xs = G.get(aid)!.slice().sort((p, r) => EVENT_OUTCOME_RANK[p.oc] - EVENT_OUTCOME_RANK[r.oc]); const st = stOf(xs); const op = open.has(aid); return (
        <section key={aid} className="sumcard">
          <button type="button" className="top" onClick={() => toggle(aid)} aria-expanded={op}>
            <div className="min-w-0 flex-1"><b>{xs[0].a.n}</b><div className="muted text-xs">{xs.length} personne{xs.length > 1 ? "s" : ""}{st.fus ? ` · follow up ${Math.min(st.done + st.rv, st.fus)} / ${st.fus}` : ""}</div></div>
            <div className="flex shrink-0 flex-col items-end gap-1"><Pill k={best(xs)} /><Next st={st} /></div>
            <span className="text-[var(--muted)]" aria-hidden="true">{op ? "▴" : "▾"}</span>
          </button>
          {op && <div className="detail">{detail(xs)}</div>}
        </section>); })}
      {!rowsA.length && <div className="card muted text-center text-sm">Aucune rencontre dans ce filtre</div>}
      <div className="flex gap-2">
        <button type="button" className="btn-sm flex-1 justify-center" onClick={() => start(async () => { const r = await addFollowupsToCallList(E); if (r.ok) say(`${r.count} contact${(r.count ?? 0) > 1 ? "s" : ""} ajouté${(r.count ?? 0) > 1 ? "s" : ""} à ta liste`); router.refresh(); })}>☎ Follow up → cold call</button>
        <a className="btn-sm flex-1 justify-center" href={`/api/events/export?ev=${encodeURIComponent(E)}`}>⬇ Export CSV</a>
      </div>
      <details className="card"><summary className="cursor-pointer text-[14px] font-semibold text-[var(--navy)]">Fil du salon <span className="muted text-xs font-normal">· {byO.length} rencontre{byO.length > 1 ? "s" : ""}</span></summary>
        {byO.slice(0, 20).map((x) => <div key={x.c.id} className="flex items-center gap-2.5 border-t border-[var(--line)] py-2 text-sm"><i className="h-2 w-2 shrink-0 rounded-full" style={{ background: DOT[x.oc] }} /><div className="min-w-0 flex-1"><Link className="font-medium text-[var(--navy)]" href={`/contacts/${x.c.id}`}>{x.c.fn} {x.c.ln}</Link><div className="muted text-xs">{x.a.n} · {EVENT_OUTCOMES[x.oc]} · {tm(x.m.at)}</div></div><Own o={x.m.by} /></div>)}
      </details>
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="kpis !mb-0">
        <div className="kpi accent"><div className="lab">Comptes touchés</div><div className="val">{touched} <span className="text-[15px] font-normal opacity-70">/ {h.total}</span></div><div className="det">{h.seen} vus · {h.total ? Math.round((touched / h.total) * 100) : 0} % des comptes présents</div></div>
        <div className="kpi"><div className="lab">Key People rencontrés</div><div className="val">{metT} <span className="text-[15px] text-[var(--green-dark)]">{regT ? Math.round((metT / regT) * 100) : 0} %</span></div><div className="det">sur {regT} Key People inscrit{regT > 1 ? "s" : ""} · {met.length} rencontré{met.length > 1 ? "s" : ""} au total</div></div>
        <div className="kpi"><div className="lab">RDV pris</div><div className="val text-[var(--green-dark)]">{oc("rdv") + pe}</div><div className="det">{met.length ? Math.round(((oc("rdv") + pe) / met.length) * 100) : 0} % des rencontres · {oc("rdv")} sur place · {pe} post-évènement</div></div>
        <div className="kpi"><div className="lab">Follow up faits</div><div className="val">{fuDone} <span className="text-[15px] font-normal text-[var(--muted)]">/ {fuAll.length}</span></div><div className="det">{fuAll.length - fuDone} à faire · {oc("int")} intéressé{oc("int") > 1 ? "s" : ""} · {oc("no")} pas intéressé{oc("no") > 1 ? "s" : ""}</div></div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="seg sm" role="group" aria-label="Par utilisateur">{([["all", "Tous", met.length], ["BL", "Boris", met.filter((x) => x.m.by === "BL").length], ["PM", "Paul", met.filter((x) => x.m.by === "PM").length]] as const).map(([k, l, n]) => <button key={k} type="button" className={O === k ? "on" : ""} aria-pressed={O === k} onClick={() => setO(k)}>{l} <span className="opacity-60">{n}</span></button>)}</span>
        <button type="button" className={`chip ${OC === "all" ? "on-navy" : ""}`} onClick={() => setOC("all")}>Toutes<span className="c">{byO.length}</span></button>
        {EVENT_OUTCOME_ORDER.map((k) => <button key={k} type="button" className={`chip ${OC === k ? "on-navy" : ""}`} onClick={() => setOC(k)}><i className="inline-block h-2 w-2 rounded-full" style={{ background: DOT[k] }} />{EVENT_OUTCOMES[k]}<span className="c">{byO.filter((x) => x.oc === k).length}</span></button>)}
        <input type="search" className="input ml-auto w-full sm:w-80" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une personne, une société, une note…" aria-label="Rechercher" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,1.3fr)]">
        <section className="card min-w-0 overflow-hidden p-0">
          <div className="flex flex-wrap items-center gap-2 px-4 py-3"><b className="text-[15px] text-[var(--navy)]">{rowsA.length} société{rowsA.length > 1 ? "s" : ""} rencontrée{rowsA.length > 1 ? "s" : ""}</b><span className="muted text-sm">· {F.length} personne{F.length > 1 ? "s" : ""}</span><span className="flex-1" />{toast && <span className="text-xs text-[var(--green-dark)]">{toast}</span>}
            <button type="button" className="btn-sm" onClick={() => start(async () => { const r = await addFollowupsToCallList(E); if (r.ok) say(`${r.count} contact${(r.count ?? 0) > 1 ? "s" : ""} ajouté${(r.count ?? 0) > 1 ? "s" : ""} à ta liste de cold call`); router.refresh(); })} title="Follow up à faire, RDV et intéressés → ma liste de cold call">☎ Follow up → cold call</button>
            <a className="btn-sm" href={`/api/events/export?ev=${encodeURIComponent(E)}`}>⬇ Export CSV</a></div>
          <div className="overflow-x-auto"><table className="evtable w-full text-left text-sm">
            <thead><tr><th>Société</th><th>Personnes rencontrées</th><th>Meilleur résultat</th><th className="text-right">Follow up</th><th>Prochaine étape</th><th /></tr></thead>
            <tbody>{rowsA.map((aid) => { const xs = G.get(aid)!.slice().sort((p, r) => EVENT_OUTCOME_RANK[p.oc] - EVENT_OUTCOME_RANK[r.oc]); const st = stOf(xs); const op = open.has(aid); return <Row key={aid} aid={aid} xs={xs} st={st} op={op} />; })}{!rowsA.length && <tr><td colSpan={6} className="muted px-3 py-6 text-center">Aucune rencontre dans ce filtre</td></tr>}</tbody>
          </table></div>
        </section>
        <section className="card min-w-0 self-start"><h3 className="text-[15px] font-semibold">Fil du salon</h3><div className="muted mb-1 text-xs">les dernières rencontres{O !== "all" ? ` de ${ownerName(O)}` : ""}</div>
          {byO.slice(0, 14).map((x) => <div key={x.c.id} className="flex items-center gap-2.5 border-t border-[var(--line)] py-2 text-sm"><span className="muted w-10 shrink-0 whitespace-pre-line text-[11px] leading-tight">{tm(x.m.at).replace(" ", "\n")}</span><i className="h-2 w-2 shrink-0 rounded-full" style={{ background: DOT[x.oc] }} /><div className="min-w-0 flex-1"><Link className="font-medium text-[var(--navy)] hover:underline" href={`/contacts/${x.c.id}`}>{x.c.fn} {x.c.ln}</Link><div className="muted text-xs">{x.a.n} · {EVENT_OUTCOMES[x.oc]}</div></div><Own o={x.m.by} /></div>)}
          {!byO.length && <div className="muted text-sm">Aucune rencontre</div>}
          <div className="muted mt-2 border-t border-[var(--line)] pt-2 text-[11px]">{(["BL", "PM"] as const).map((o) => `${ownerName(o)} : ${acc(o)} comptes · ${met.filter((x) => x.m.by === o).length} rencontres · ${met.filter((x) => x.m.by === o && x.oc === "rdv").length + rdvPostEvent(met, o)} RDV`).join(" · ")}</div>
        </section>
      </div>
    </div>
  );

  function Row({ aid, xs, st, op }: { aid: string; xs: MetEntry[]; st: ReturnType<typeof stOf>; op: boolean }) {
    return <>
      <tr className="cursor-pointer" onClick={() => toggle(aid)}>
        <td><b className="text-[var(--navy)]">{xs[0].a.n}</b><div className="muted text-xs">{xs.length} personne{xs.length > 1 ? "s" : ""}</div></td>
        <td><span className="inline-flex gap-1">{xs.slice(0, 6).map((x) => <span key={x.c.id} className="avtiny" title={`${x.c.fn} ${x.c.ln}`}>{initialsOf(x.c)}</span>)}{xs.length > 6 && <span className="muted self-center pl-1 text-xs">+{xs.length - 6}</span>}</span></td>
        <td><Pill k={best(xs)} /></td>
        <td className="text-right">{st.fus ? <><b>{Math.min(st.done + st.rv, st.fus)}</b><span className="muted"> / {st.fus}</span></> : <span className="muted">—</span>}</td>
        <td><Next st={st} /></td><td className="w-8 text-[var(--muted)]">{op ? "▴" : "▾"}</td>
      </tr>
      {op && <tr className="detail"><td colSpan={6}>{detail(xs)}</td></tr>}
    </>;
  }
  function Editor({ x }: { x: MetEntry }) {
    const [oc2, setOc2] = useState<EventOutcome>(x.oc); const [nt, setNt] = useState(x.m.nt ?? ""); const [pending, go] = useTransition();
    return <div className="my-1 rounded-xl border border-[var(--line)] bg-white p-3 text-sm"><div className="mb-2 font-medium text-[var(--navy)]">{x.c.fn} {x.c.ln} <span className="muted text-xs font-normal">{x.m.by ? `par ${ownerName(x.m.by)}` : ""}</span></div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{EVENT_OUTCOME_ORDER.map((k) => <button key={k} type="button" className={`oc ${OC_STYLE[k]} ${oc2 === k ? "sel" : ""}`} onClick={() => setOc2(k)}><b>{EVENT_OUTCOMES[k]}</b></button>)}</div>
      <textarea className="input mt-2 min-h-20" value={nt} onChange={(e) => setNt(e.target.value)} placeholder="Contenu de l'échange…" />
      <div className="mt-2 flex justify-end gap-2"><button type="button" className="btn-sm" onClick={() => setEdit(null)}>Annuler</button><button type="button" className="btn-sm btn-primary" disabled={pending} onClick={() => go(async () => { await updateEncounter({ contactId: x.c.id, eventId: E, outcome: oc2, note: nt }); setEdit(null); router.refresh(); })}>Enregistrer</button></div></div>;
  }
}
export type { EvPerson };
