"use client";
import CalendarIcon from "@/components/CalendarIcon";
import PhoneIcon from "@/components/PhoneIcon";
import { useMemo, useState, useTransition, useDeferredValue } from "react";
import EventBriefModal from "./EventBriefModal";
import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import type { EventData, EvAccount, EvPerson } from "@/lib/queries/events";
import { openContact } from "@/components/openContact";
import { fmtDate } from "@/lib/format";
import type { AccountRow } from "@/lib/queries/accounts";
import { norm, EVENT_OUTCOMES, metOutcome } from "@sbcrm/core";
import { accSeen, accSeenBy, metTime } from "@/lib/eventStats";
import { ownerName } from "@/lib/format";
import { removeEncounter, addAccountToEvent, quickAddPerson, searchEventOthers } from "@/app/actions/events";
import { toggleCallList } from "@/app/actions/coldcall";
import EncounterSheet from "./EncounterSheet";
import FollowupLabel from "./FollowupLabel";
import Modal from "@/components/Modal";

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
  const [rdvList, setRdvList] = useState<EvAccount | null>(null);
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
  // contacts non inscrits des comptes présents : cherchés côté serveur (la page n'embarque plus les milliers de contacts)
  const { data: othersRes } = useSWR(searching ? ["ev-others", E, nq] : null, () => searchEventOthers(E, dq), { keepPreviousData: true, revalidateOnFocus: false });
  const others = useMemo(() => (othersRes ?? []).filter(({ a }) => hits.get(a.id) !== "ALL"), [othersRes, hits]);
  const present = useMemo(() => new Set(data.accounts.map((a) => a.id)), [data.accounts]);
  const otherAccounts = useMemo(() => searching && accIdx ? accIdx.rows.filter((a) => !present.has(a.id) && norm(a.n).includes(nq)).slice(0, 5) : [], [accIdx, nq, present, searching]);

  const counts = { todo: data.accounts.filter((a) => !accSeen(a)).length, done: data.accounts.filter(accSeen).length, all: data.accounts.length, mine: data.accounts.filter((a) => ownerOf(a) === me).length };
  const catOn = kp || rdvOnly;
  const list = (searching ? data.accounts.filter((a) => hits.has(a.id)) : data.accounts.filter((a) => flt === "all" || (flt === "todo" ? !accSeen(a) : flt === "done" ? accSeen(a) : ownerOf(a) === me)))
    .filter((a) => (searching && hits.get(a.id) === "ALL") || !catOn || people(a).length);
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const mark = (p: EvPerson, a: { n: string }) => {
    if (p.met) { if (confirm(`Retirer la rencontre avec ${p.fn} ${p.ln} ? Son follow up éventuel est aussi retiré. L'interaction déjà loggée reste dans l'historique.`)) start(async () => { await removeEncounter(p.id, E); router.refresh(); }); return; }
    setSheet({ id: p.id, fn: p.fn, ln: p.ln, ti: p.ti, an: a.n });
  };

  const Row = ({ p, a }: { p: EvPerson; a: EvAccount }) => (
    <div className="evrow">
      <button type="button" className={`evcheck sm ${p.met ? "on" : ""}`} onClick={() => mark(p, a)} aria-label={p.met ? "Rencontré" : "Marquer rencontré"} title={p.met ? "Rencontré · cliquer pour retirer" : "Marquer rencontré"}>{p.met ? "✓" : ""}</button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5"><Link className="font-medium text-[var(--navy)] hover:underline" href={`/contacts/${p.id}`}>{p.fn} {p.ln}</Link>
          {p.kp && <span className="star on text-[13px]" title="Key people">★</span>}
          {p.rdv && <span className="pill pill-navy" title={`Déjà rencontré : ${p.rdv.why.join(" · ")}`}><CalendarIcon /> RDV{p.rdv.who.length ? ` · ${p.rdv.who.map(ownerName).join(" + ")}` : ""}</span>}
          {p.reg && <span className="pill pill-warn">inscrit</span>}</div>
        <div className="muted text-xs">{p.ti || p.jcl}{p.co && <span className="ml-1 rounded bg-zinc-100 px-1">{p.co}</span>}{p.met && ` · vu ${p.met.by ? "par " + ownerName(p.met.by) + " " : ""}à ${metTime(p.met)}${p.met.oc ? " · " + EVENT_OUTCOMES[metOutcome(p.met)] : ""}`}</div>
      </div>
      <FollowupLabel p={p} eventId={E} />
      <button type="button" className={`telbtn ${p.cl ? "on" : ""}`} aria-pressed={p.cl} title={p.cl ? "Dans ta liste d'appels" : "Ajouter à ta liste d'appels"} onClick={() => start(async () => { await toggleCallList(p.id); router.refresh(); })}><PhoneIcon /></button>
    </div>
  );
  const People = ({ a }: { a: EvAccount }) => {
    const only = hits.get(a.id);
    if (only === "ALL") return <>
      {a.people.map((p) => <Row key={p.id} p={p} a={a} />) }{!a.people.length && <div className="muted py-1 text-xs">Aucun inscrit de cette société.</div>}
      {a.others.length > 0 && <><div className="muted mt-2 text-[11px] font-semibold uppercase tracking-wide">Autres contacts de {a.n} dans le CRM · {a.others.length}</div>{a.others.slice(0, 150).map((p) => <Row key={p.id} p={p} a={a} />)}</>}
      <button type="button" className="btn-sm mt-2" onClick={() => setQuick(a.id)}>+ Ajouter une personne rencontrée</button></>;
    const P = only && only.length ? only : people(a);
    return <>{P.map((p) => <Row key={p.id} p={p} a={a} />)}{!P.length && <div className="muted py-1 text-xs">Aucune personne dans ces catégories.</div>}
      {only && only.length > 0 && <div className="muted text-xs">Résultats de la recherche · effacer la recherche pour voir tout le compte</div>}
      <button type="button" className="btn-sm mt-2" onClick={() => setQuick(a.id)}>+ Ajouter une personne rencontrée</button></>;
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="bigsearch !mb-0">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" strokeLinecap="round" /></svg>
        <input type="search" placeholder="Je viens de parler à… (nom, compte)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher une personne ou un compte" />
        {toast && <span className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-[var(--green-soft)] px-2.5 py-1 text-xs font-medium text-[var(--green-dark)]">{toast}</span>}
      </div>
      {!searching && (
        <div className="flex flex-wrap items-center gap-1.5">
          {([["todo", "À voir"], ["done", "Vus"], ["all", "Tous"], ["mine", "Mes comptes"]] as const).map(([v, l]) => <button key={v} type="button" className={`chip ${flt === v ? "on-navy" : ""}`} aria-pressed={flt === v} onClick={() => setFlt(v)}>{l}<span className="c">{counts[v]}</span></button>)}
          <span className="flex-1" />
          <button type="button" className="btn" onClick={() => setAddAcc(true)}>+ Compte présent</button>
        </div>
      )}
      <div className="evseg" role="group" aria-label="Personnes affichées">
        <button type="button" className={!kp ? "on" : ""} aria-pressed={!kp} onClick={() => setKp(false)}>Tous</button>
        <button type="button" className={kp ? "on" : ""} aria-pressed={kp} onClick={() => setKp(true)} title="Commercial excellence, Digital, IT et Sales ops">★ Key People</button>
        <button type="button" className={rdvOnly ? "on" : ""} aria-pressed={rdvOnly} onClick={() => setRdvOnly(!rdvOnly)} title="Uniquement les personnes déjà rencontrées en RDV par Boris ou Paul"><CalendarIcon /> RDV</button>
      </div>
      <div className="flex flex-col gap-2.5">
        {list.map((a) => { const isOpen = searching || open.has(a.id); const who = ["BL", "PM"].filter((o) => accSeenBy(a, o)).map(ownerName); const seen = a.people.filter((p) => p.met).length; const nMet = [...a.people, ...a.others].filter((p) => p.rdv).length;
          return (
            <section key={a.id} className={`card evacc ${isOpen ? "open" : ""}`}>
              <div className="flex items-center gap-3">
                <span className={`evcheck ${accSeen(a) ? "on" : ""}`} title={accSeen(a) ? "Vu : au moins une personne rencontrée" : "Pas encore vu"}>{accSeen(a) ? "✓" : ""}</span>
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => toggle(a.id)} aria-expanded={isOpen}><div className="nm">{a.n}</div><div className="muted text-xs">{ownerName(ownerOf(a))} · {a.people.length} inscrit{a.people.length > 1 ? "s" : ""}{seen ? ` · ${seen} rencontré${seen > 1 ? "s" : ""}` : ""}{who.length ? ` · vu par ${who.join(" et ")}` : ""}</div></button>
                <button type="button" className={`aibtn ${a.brief ? "on" : ""}`} onClick={() => setBrief({ id: a.id, name: a.n, has: a.brief })} title={a.brief ? "Brief IA prêt : CRM, suggestions, voice assistant, sales team" : "Générer le brief IA du compte"} aria-label={`Brief IA ${a.n}`}>✦</button>
                {(a.nRdv > 0 || nMet > 0) && <button type="button" className="rdvpill" onClick={() => setRdvList(a)} title={`${a.nRdv} RDV au total avec ${a.n}${nMet ? ` · ${nMet} contact${nMet > 1 ? "s" : ""} déjà rencontré${nMet > 1 ? "s" : ""}` : ""} · cliquer pour la liste`} aria-label={`${a.nRdv} RDV avec ${a.n}`}><CalendarIcon /> {a.nRdv || nMet}</button>}
                <button type="button" className="caret" onClick={() => toggle(a.id)} aria-label={isOpen ? "Replier" : "Déplier"}>{isOpen ? "▴" : "▾"}</button>
              </div>
              {isOpen && <div className="mt-2 border-t border-[var(--line)] pt-1"><People a={a} /></div>}
            </section>
          ); })}
      </div>
      {!list.length && !searching && <div className="card muted text-center text-sm">Aucun compte dans ce filtre</div>}
      {searching && (others.length > 0 || otherAccounts.length > 0) && (
        <section className="card"><div className="muted mb-1 text-[11px] font-semibold uppercase tracking-wide">Hors de la liste de cet évènement</div>
          {otherAccounts.map((a) => <div key={a.id} className="evrow"><div className="flex-1"><div className="font-medium text-[var(--navy)]">{a.n}</div><div className="muted text-xs">Compte · {ownerName(a.o)}</div></div><button type="button" className="btn-sm" onClick={() => start(async () => { await addAccountToEvent(a.id, E); router.refresh(); })}>+ Ajouter à l'évènement</button></div>)}
          {others.map(({ p, a }) => <div key={p.id} className="evrow"><button type="button" className="evcheck sm" onClick={() => mark(p, a)} aria-label="Marquer rencontré" /><div className="min-w-0 flex-1"><Link className="font-medium text-[var(--navy)] hover:underline" href={`/contacts/${p.id}`}>{p.fn} {p.ln}</Link><div className="muted text-xs">{a.n}{p.ti && ` · ${p.ti}`}</div></div></div>)}
        </section>
      )}
      {searching && !list.length && !others.length && !otherAccounts.length && <div className="card muted text-center text-sm">Aucun résultat</div>}
      {sheet && <EncounterSheet person={sheet} eventId={E} onClose={() => setSheet(null)} onSaved={say} />}
      {addAcc && <AddAccount accounts={accIdx?.rows ?? []} present={present} onPick={(id) => start(async () => { await addAccountToEvent(id, E); setAddAcc(false); router.refresh(); })} onClose={() => setAddAcc(false)} />}
      {quick && <QuickPerson accountId={quick} accountName={data.accounts.find((a) => a.id === quick)?.n ?? ""} eventId={E} jc={data.jc} onClose={() => setQuick(null)} onCreated={(id, fn, ln, ti) => { setQuick(null); setSheet({ id, fn, ln, ti, an: data.accounts.find((a) => a.id === quick)?.n ?? "" }); }} />}
      {brief && <EventBriefModal accountId={brief.id} name={brief.name} hasBrief={brief.has} aiEnabled={data.ai} onClose={() => setBrief(null)} />}
      {rdvList && (
        <Modal label={`RDV avec ${rdvList.n}`} width="max-w-xl" onClose={() => setRdvList(null)} title={<><CalendarIcon size={16} /> {rdvList.nRdv} RDV avec {rdvList.n}</>} sub={rdvList.nRdv ? "Du plus récent au plus ancien · cliquer sur un participant ouvre sa fiche" : "Aucun RDV loggé dans le CRM : les personnes ci-dessous sont marquées « déjà rencontrées » d'après les anciennes notes Notion ou leur statut."}
          footer={<><Link className="btn" href={`/comptes/${rdvList.id}`}>Ouvrir le compte ↗</Link><span className="flex-1" /><button type="button" className="btn-primary" onClick={() => setRdvList(null)}>Fermer</button></>}>
          {rdvList.rdvs.length > 0 && <ul className="rdvlist">
            {rdvList.rdvs.map((r) => <li key={r.id}>
              <div className="when">{fmtDate(r.date)}</div>
              <div className="min-w-0 flex-1"><div className="ttl">{r.title || "RDV"}</div><div className="muted text-xs">par {ownerName(r.by)}{r.who.length ? " · avec " : ""}{r.who.map((w, i) => <span key={w.id}>{i > 0 && ", "}<button type="button" className="link" onClick={() => { setRdvList(null); openContact(w.id); }}>{w.name}</button></span>)}</div></div>
            </li>)}
          </ul>}
          {rdvList.rdvs.length === 0 && <ul className="rdvlist">
            {[...rdvList.people, ...rdvList.others].filter((p) => p.rdv).map((p) => <li key={p.id}>
              <div className="when">{p.rdv?.rdvDate ? fmtDate(p.rdv.rdvDate) : "—"}</div>
              <div className="min-w-0 flex-1"><button type="button" className="ttl link" onClick={() => { setRdvList(null); openContact(p.id); }}>{p.fn} {p.ln}</button><div className="muted text-xs">{p.ti}{p.ti ? " · " : ""}{p.rdv?.why.join(" · ")}{p.rdv?.who.length ? ` · ${p.rdv.who.map(ownerName).join(" + ")}` : ""}</div></div>
            </li>)}
          </ul>}
        </Modal>
      )}
    </div>
  );
}

function AddAccount({ accounts, present, onPick, onClose }: { accounts: AccountRow[]; present: Set<string>; onPick: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState(""); const nq = norm(q).trim();
  const L = accounts.filter((a) => !nq || norm(a.n).includes(nq)).sort((x, y) => (nq ? Number(!norm(x.n).startsWith(nq)) - Number(!norm(y.n).startsWith(nq)) : 0) || y.nc - x.nc).slice(0, 40);
  return (
    <Modal label="Ajouter un compte présent" title="Ajouter un compte présent" sub="Un compte sans inscrit mais présent sur le salon" onClose={onClose} width="max-w-md">
      <input className="input" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un compte…" aria-label="Rechercher un compte" />
      <div className="mt-2 max-h-80 overflow-y-auto">{L.map((a) => <button key={a.id} type="button" className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-[#f4f6f9]" onClick={() => onPick(a.id)}><span className="flex-1"><span className="block font-medium text-[var(--navy)]">{a.n}</span><span className="muted text-xs">{ownerName(a.o)} · {a.nc} contacts</span></span>{present.has(a.id) && <span className="pill pill-ok">déjà présent</span>}</button>)}{!accounts.length && <div className="muted py-2 text-sm">Chargement…</div>}</div>
    </Modal>
  );
}

function QuickPerson({ accountId, accountName, eventId, jc, onClose, onCreated }: { accountId: string; accountName: string; eventId: string; jc: { value: string; label: string }[]; onClose: () => void; onCreated: (id: string, fn: string, ln: string, ti: string) => void }) {
  const [pending, start] = useTransition(); const [err, setErr] = useState("");
  const [v, setV] = useState({ firstName: "", lastName: "", title: "", jobCategory: "", email: "" });
  const F = (k: keyof typeof v, label: string, type = "text") => <div><label className="label">{label}</label><input className="input" type={type} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></div>;
  return (
    <Modal label="Personne rencontrée" title="Personne rencontrée" sub={accountName} onClose={onClose} width="max-w-md"
      footer={<><button type="button" className="btn" onClick={onClose}>Annuler</button><button type="button" className="btn-primary" disabled={pending} onClick={() => start(async () => { const r = await quickAddPerson({ accountId, eventId, ...v }); if (!r.ok) { setErr(r.error); return; } onCreated(r.id ?? "", v.firstName, v.lastName, v.title); })}>Ajouter et ouvrir la rencontre</button></>}>
      <div className="grid grid-cols-2 gap-3">{F("firstName", "Prénom")}{F("lastName", "Nom")}<div className="col-span-2">{F("title", "Poste")}</div>
        <div><label className="label">Catégorie</label><select className="input" value={v.jobCategory} onChange={(e) => setV({ ...v, jobCategory: e.target.value })}><option value="">—</option>{jc.map((j) => <option key={j.value} value={j.value}>{j.label}</option>)}</select></div>{F("email", "Email", "email")}</div>
      {err && <p className="mt-2 text-sm text-[var(--red)]">{err}</p>}
    </Modal>
  );
}
