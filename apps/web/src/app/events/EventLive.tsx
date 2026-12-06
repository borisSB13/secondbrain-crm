"use client";
import { useMemo, useState, useTransition, useDeferredValue } from "react";
import EventBriefModal from "./EventBriefModal";
import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import type { EventData, EvAccount, EvPerson } from "@/lib/queries/events";
import type { AccountRow } from "@/lib/queries/accounts";
import { norm, EVENT_OUTCOMES, metOutcome } from "@sbcrm/core";
import { accSeen, accSeenBy, metTime, initialsOf } from "@/lib/eventStats";
import { ownerName } from "@/lib/format";
import { removeEncounter, addAccountToEvent, quickAddPerson, addFollowupsToCallList } from "@/app/actions/events";
import { toggleCallList } from "@/app/actions/coldcall";
import EncounterSheet from "./EncounterSheet";
import FollowupLabel from "./FollowupLabel";
import PhotoButton from "./PhotoButton";

type Sheet = { id: string; fn: string; ln: string; ti: string; an: string } | null;
const fetcher = (u: string) => fetch(u).then((r) => r.json());

/** Mode Live : « je viens de parler à… », comptes présents, rencontres (viewEvents de crm.html). */
export default function EventLive({ data }: { data: EventData }) {
  const router = useRouter(); const [, start] = useTransition();
  const E = data.event.id, me = data.me;
  const [q, setQ] = useState(""); const dq = useDeferredValue(q); const nq = norm(dq).trim(); const searching = nq.length >= 2;
  const [flt, setFlt] = useState<"todo" | "done" | "all" | "mine">("todo");
  const [kp, setKp] = useState(false); const [rdvOnly, setRdvOnly] = useState(false);
  const [brief, setBrief] = useState<{ id: string; name: string; has: boolean } | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [sheet, setSheet] = useState<Sheet>(null); const [toast, setToast] = useState("");
  const [addAcc, setAddAcc] = useState(false); const [quick, setQuick] = useState<string | null>(null);
  const { data: accIdx } = useSWR<{ rows: AccountRow[] }>(addAcc || searching ? "/api/accounts/index" : null, fetcher);
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(""), 2500); };
  const ownerOf = (a: EvAccount) => a.who || a.o;
  const people = (a: EvAccount) => a.people.filter((p) => (!kp || p.kp) && (!rdvOnly || !!p.rdv));

  // recherche : comptes (nom) → tout le compte ; sinon personnes inscrites (nom + poste)
  const hits = useMemo(() => {
    const h = new Map<string, "ALL" | EvPerson[]>(); if (!searching) return h;
    for (const a of data.accounts) {
      if (norm(a.n).includes(nq)) { h.set(a.id, "ALL"); continue; }
      const pm = a.people.filter((p) => norm(`${p.fn} ${p.ln} ${p.ti}`).includes(nq)); if (pm.length) h.set(a.id, pm);
    }
    return h;
  }, [data.accounts, nq, searching]);
  const others = useMemo(() => searching ? data.accounts.flatMap((a) => hits.get(a.id) === "ALL" ? [] : a.others.filter((p) => norm(`${p.fn} ${p.ln} ${a.n} ${p.ti}`).includes(nq)).map((p) => ({ p, a }))).slice(0, 15) : [], [data.accounts, hits, nq, searching]);
  const present = useMemo(() => new Set(data.accounts.map((a) => a.id)), [data.accounts]);
  const otherAccounts = useMemo(() => searching && accIdx ? accIdx.rows.filter((a) => !present.has(a.id) && norm(a.n).includes(nq)).slice(0, 5) : [], [accIdx, nq, present, searching]);

  const counts = { todo: data.accounts.filter((a) => !accSeen(a)).length, done: data.accounts.filter(accSeen).length, all: data.accounts.length, mine: data.accounts.filter((a) => ownerOf(a) === me).length };
  const catOn = kp || rdvOnly;
  const list = (searching ? data.accounts.filter((a) => hits.has(a.id)) : data.accounts.filter((a) => flt === "all" || (flt === "todo" ? !accSeen(a) : flt === "done" ? accSeen(a) : ownerOf(a) === me)))
    .filter((a) => (searching && hits.get(a.id) === "ALL") || !catOn || people(a).length);
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const mark = (p: EvPerson, a: EvAccount) => {
    if (p.met) { if (confirm(`Retirer la rencontre avec ${p.fn} ${p.ln} ? Son follow up éventuel est aussi retiré. L'interaction déjà loggée reste dans l'historique.`)) start(async () => { await removeEncounter(p.id, E); router.refresh(); }); return; }
    setSheet({ id: p.id, fn: p.fn, ln: p.ln, ti: p.ti, an: a.n });
  };

  const Row = ({ p, a }: { p: EvPerson; a: EvAccount }) => (
    <div className="flex items-center gap-2 border-t border-zinc-100 py-1.5 text-sm">
      <button type="button" className={`h-7 w-7 shrink-0 rounded-md border-2 text-base ${p.met ? "border-emerald-500 bg-emerald-500 text-white" : "border-zinc-300 bg-white hover:border-[var(--navy)]"}`} onClick={() => mark(p, a)} aria-label={p.met ? "Rencontré" : "Marquer rencontré"}>{p.met ? "✓" : ""}</button>
      {(p.photo || (kp && p.kp)) && <PhotoButton p={p} eventId={E} />}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5"><Link className="font-medium hover:underline" href={`/contacts/${p.id}`}>{p.fn} {p.ln}</Link>
          {p.rdv && <span className="rounded bg-blue-50 px-1.5 text-[11px] text-[var(--navy)]" title={`Déjà rencontré : ${p.rdv.why.join(" · ")}`}>📅 RDV{p.rdv.who.length ? ` · ${p.rdv.who.map(ownerName).join(" + ")}` : ""}</span>}
          {p.reg && <span className="rounded bg-orange-50 px-1.5 text-[11px] text-orange-800">inscrit</span>}</div>
        <div className="muted text-xs">{p.ti || p.jcl}{p.co && <span className="ml-1 rounded bg-zinc-100 px-1">{p.co}</span>}{p.met && ` · vu ${p.met.by ? "par " + ownerName(p.met.by) + " " : ""}à ${metTime(p.met)}${p.met.oc ? " · " + EVENT_OUTCOMES[metOutcome(p.met)] : ""}`}</div>
      </div>
      <FollowupLabel p={p} eventId={E} />
      <button type="button" className={`btn-sm ${p.cl ? "border-[var(--navy)] bg-[var(--navy)] text-white" : ""}`} aria-pressed={p.cl} title={p.cl ? "Dans ta liste d'appels" : "Ajouter à ta liste d'appels"} onClick={() => start(async () => { await toggleCallList(p.id); router.refresh(); })}>☎</button>
    </div>
  );
  const People = ({ a }: { a: EvAccount }) => {
    const only = hits.get(a.id);
    if (only === "ALL") return <>
      {a.people.map((p) => <Row key={p.id} p={p} a={a} />) }{!a.people.length && <div className="muted py-1 text-xs">Aucun inscrit de cette société.</div>}
      {a.others.length > 0 && <><div className="muted mt-2 text-xs font-semibold uppercase">Autres contacts de {a.n} dans le CRM · {a.others.length}</div>{a.others.slice(0, 150).map((p) => <Row key={p.id} p={p} a={a} />)}</>}
      <button type="button" className="btn-sm mt-2" onClick={() => setQuick(a.id)}>+ Ajouter une personne rencontrée</button></>;
    const P = only && only.length ? only : people(a);
    return <>{P.map((p) => <Row key={p.id} p={p} a={a} />)}{!P.length && <div className="muted py-1 text-xs">Aucune personne dans ces catégories.</div>}
      {only && only.length > 0 && <div className="muted text-xs">Résultats de la recherche · effacer la recherche pour voir tout le compte</div>}
      <button type="button" className="btn-sm mt-2" onClick={() => setQuick(a.id)}>+ Ajouter une personne rencontrée</button></>;
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="relative"><input type="search" className="input py-2 text-base" placeholder="Je viens de parler à… (nom, compte)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher une personne ou un compte" />{toast && <span className="absolute top-full mt-1 rounded bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800">{toast}</span>}</div>
      {!searching && (
        <div className="flex flex-wrap items-center gap-1.5">
          {([["todo", "À voir"], ["done", "Vus"], ["all", "Tous"], ["mine", "Mes comptes"]] as const).map(([v, l]) => <button key={v} type="button" className={`chip ${flt === v ? "on" : ""}`} onClick={() => setFlt(v)}>{l} <span className="opacity-70">{counts[v]}</span></button>)}
          <span className="flex-1" />
          <button type="button" className="btn-sm" onClick={() => start(async () => { const r = await addFollowupsToCallList(E); if (r.ok) say(`${r.count} contact${(r.count ?? 0) > 1 ? "s" : ""} ajouté${(r.count ?? 0) > 1 ? "s" : ""} à ta liste de cold call`); router.refresh(); })} title="Follow up à faire, RDV et intéressés → ma liste de cold call">☎ Follow up → cold call</button>
          <button type="button" className="btn-sm" onClick={() => setAddAcc(true)}>+ Compte présent</button>
        </div>
      )}
      <div className="flex gap-1.5" role="group" aria-label="Personnes affichées">
        <button type="button" className={`chip ${!kp ? "on" : ""}`} onClick={() => setKp(false)}>Tous</button>
        <button type="button" className={`chip ${kp ? "on" : ""}`} onClick={() => setKp(true)} title="Commercial excellence, Digital, IT et Sales ops">★ Key People</button>
        <button type="button" className={`chip ${rdvOnly ? "on" : ""}`} aria-pressed={rdvOnly} onClick={() => setRdvOnly(!rdvOnly)} title="Uniquement les personnes déjà rencontrées en RDV par Boris ou Paul">📅 RDV</button>
      </div>
      {list.map((a) => { const isOpen = searching || open.has(a.id); const who = ["BL", "PM"].filter((o) => accSeenBy(a, o)).map(ownerName); const seen = a.people.filter((p) => p.met).length; const nRdv = [...a.people, ...a.others].filter((p) => p.rdv).length;
        return (
          <section key={a.id} className="card py-3">
            <div className="flex items-center gap-2">
              <span className={`inline-flex h-6 w-6 items-center justify-center rounded-md border-2 text-sm ${accSeen(a) ? "border-emerald-500 bg-emerald-500 text-white" : "border-zinc-200"}`} title={accSeen(a) ? "Vu : au moins une personne rencontrée" : "Pas encore vu"}>{accSeen(a) ? "✓" : ""}</span>
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => toggle(a.id)}><div className="font-medium">{a.n}</div><div className="muted text-xs">{ownerName(ownerOf(a))} · {a.people.length} inscrit{a.people.length > 1 ? "s" : ""}{seen ? ` · ${seen} rencontré${seen > 1 ? "s" : ""}` : ""}{who.length ? ` · vu par ${who.join(" et ")}` : ""}</div></button>
              <button type="button" className={`btn-sm ${a.brief ? "border-violet-300 text-violet-700" : "text-zinc-400"}`} onClick={() => setBrief({ id: a.id, name: a.n, has: a.brief })} title="Brief IA du compte : CRM, suggestions, voice assistant, sales team" aria-label={`Brief IA ${a.n}`}>✦</button>
              {nRdv > 0 && <Link className="btn-sm" href={`/comptes/${a.id}`} title={`Contacts de ${a.n} déjà rencontrés en RDV`}>📅 {nRdv}</Link>}
              <button type="button" className="px-1 text-zinc-400" onClick={() => toggle(a.id)} aria-label={isOpen ? "Replier" : "Déplier"}>{isOpen ? "▴" : "▾"}</button>
            </div>
            {isOpen && <div className="mt-2"><People a={a} /></div>}
          </section>
        ); })}
      {!list.length && !searching && <div className="card muted text-center text-sm">Aucun compte dans ce filtre</div>}
      {searching && (others.length > 0 || otherAccounts.length > 0) && (
        <section className="card py-3"><div className="muted mb-1 text-xs">Hors de la liste de cet événement</div>
          {otherAccounts.map((a) => <div key={a.id} className="flex items-center gap-2 border-t border-zinc-100 py-1.5 text-sm"><div className="flex-1"><div className="font-medium">{a.n}</div><div className="muted text-xs">Compte · {ownerName(a.o)}</div></div><button type="button" className="btn-sm" onClick={() => start(async () => { await addAccountToEvent(a.id, E); router.refresh(); })}>+ Ajouter à l'événement</button></div>)}
          {others.map(({ p, a }) => <div key={p.id} className="flex items-center gap-2 border-t border-zinc-100 py-1.5 text-sm"><button type="button" className="h-7 w-7 shrink-0 rounded-md border-2 border-zinc-300 bg-white" onClick={() => mark(p, a)} aria-label="Marquer rencontré" /><div className="min-w-0 flex-1"><Link className="font-medium hover:underline" href={`/contacts/${p.id}`}>{p.fn} {p.ln}</Link><div className="muted text-xs">{a.n}{p.ti && ` · ${p.ti}`}</div></div></div>)}
        </section>
      )}
      {searching && !list.length && !others.length && !otherAccounts.length && <div className="card muted text-center text-sm">Aucun résultat</div>}
      {sheet && <EncounterSheet person={sheet} eventId={E} onClose={() => setSheet(null)} onSaved={say} />}
      {addAcc && <AddAccount accounts={accIdx?.rows ?? []} present={present} onPick={(id) => start(async () => { await addAccountToEvent(id, E); setAddAcc(false); router.refresh(); })} onClose={() => setAddAcc(false)} />}
      {quick && <QuickPerson accountId={quick} accountName={data.accounts.find((a) => a.id === quick)?.n ?? ""} eventId={E} jc={data.jc} onClose={() => setQuick(null)} onCreated={(id, fn, ln, ti) => { setQuick(null); setSheet({ id, fn, ln, ti, an: data.accounts.find((a) => a.id === quick)?.n ?? "" }); }} />}
      {brief && <EventBriefModal accountId={brief.id} name={brief.name} hasBrief={brief.has} aiEnabled={data.ai} onClose={() => setBrief(null)} />}
    </div>
  );
}

function AddAccount({ accounts, present, onPick, onClose }: { accounts: AccountRow[]; present: Set<string>; onPick: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState(""); const nq = norm(q).trim();
  const L = accounts.filter((a) => !nq || norm(a.n).includes(nq)).sort((x, y) => (nq ? Number(!norm(x.n).startsWith(nq)) - Number(!norm(y.n).startsWith(nq)) : 0) || y.nc - x.nc).slice(0, 40);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-16" onClick={onClose}>
      <div className="w-full max-w-md rounded-lg bg-white p-4 shadow-xl" role="dialog" aria-modal="true" aria-label="Ajouter un compte présent" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between"><h3 className="font-semibold">Ajouter un compte présent</h3><button type="button" className="text-xl text-zinc-400" onClick={onClose} aria-label="Fermer">×</button></div>
        <input className="input mt-2" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un compte…" />
        <div className="mt-2 max-h-80 overflow-y-auto">{L.map((a) => <button key={a.id} type="button" className="flex w-full items-center gap-2 border-t border-zinc-100 px-1 py-1.5 text-left text-sm hover:bg-zinc-50" onClick={() => onPick(a.id)}><span className="flex-1"><span className="block">{a.n}</span><span className="muted text-xs">{ownerName(a.o)} · {a.nc} contacts</span></span>{present.has(a.id) && <span className="rounded bg-emerald-50 px-1.5 text-xs text-emerald-700">déjà présent</span>}</button>)}{!accounts.length && <div className="muted py-2 text-sm">Chargement…</div>}</div>
      </div>
    </div>
  );
}

function QuickPerson({ accountId, accountName, eventId, jc, onClose, onCreated }: { accountId: string; accountName: string; eventId: string; jc: { value: string; label: string }[]; onClose: () => void; onCreated: (id: string, fn: string, ln: string, ti: string) => void }) {
  const [pending, start] = useTransition(); const [err, setErr] = useState("");
  const [v, setV] = useState({ firstName: "", lastName: "", title: "", jobCategory: "", email: "" });
  const F = (k: keyof typeof v, label: string, type = "text") => <label className="flex flex-col text-sm">{label}<input className="input" type={type} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></label>;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-16" onClick={onClose}>
      <div className="w-full max-w-md rounded-lg bg-white p-4 shadow-xl" role="dialog" aria-modal="true" aria-label="Personne rencontrée" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-semibold">Personne rencontrée · {accountName}</h3>
        <div className="mt-2 grid grid-cols-2 gap-2">{F("firstName", "Prénom")}{F("lastName", "Nom")}<div className="col-span-2">{F("title", "Poste")}</div>
          <label className="flex flex-col text-sm">Catégorie<select className="input" value={v.jobCategory} onChange={(e) => setV({ ...v, jobCategory: e.target.value })}><option value="">—</option>{jc.map((j) => <option key={j.value} value={j.value}>{j.label}</option>)}</select></label>{F("email", "Email", "email")}</div>
        {err && <p className="mt-2 text-sm text-red-700">{err}</p>}
        <div className="mt-3 flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>Annuler</button><button type="button" className="btn-primary" disabled={pending} onClick={() => start(async () => { const r = await quickAddPerson({ accountId, eventId, ...v }); if (!r.ok) { setErr(r.error); return; } onCreated(r.id ?? "", v.firstName, v.lastName, v.title); })}>Ajouter et ouvrir la rencontre</button></div>
      </div>
    </div>
  );
}
