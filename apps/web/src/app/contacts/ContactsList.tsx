"use client";
import { openContact } from "@/components/openContact";
import PhoneIcon from "@/components/PhoneIcon";
import { useEffect, useMemo, useState, useTransition, useDeferredValue } from "react";
import Link from "next/link";
import { norm, telHref } from "@sbcrm/core";
import type { ContactRow } from "@/lib/queries/contacts";
import type { ValueItem, EventItem } from "@/lib/config";
import { useIndex, countBy } from "@/components/useIndex";
import MultiSelect from "@/components/MultiSelect";
import NewContactModal from "@/components/NewContactModal";
import { fmtDate, relDate, ownerName, todayISO } from "@/lib/format";
import { toggleKeyPeople, setContactField, setStatusMany, type SheetField } from "@/app/actions/contacts";
import { bulkDeleteContacts, undoBulkDelete } from "@/app/actions/admin";
import { toggleCallList, setCallListMany } from "@/app/actions/coldcall";

type Cfg = { ct: ValueItem[]; jc: ValueItem[]; ap: ValueItem[]; events: EventItem[]; users: { code: string; name: string }[] };
type Owner = "all" | "BL" | "PM";
type SortKey = "ix" | "a" | "fn" | "ln" | "ti" | "st" | "em" | "ap" | "co" | "o" | "jc" | "last";
const IMPORT_WINDOWS = [["1", "Importés < 24 h"], ["3", "Importés < 3 jours"], ["7", "Importés < 7 jours"], ["14", "Importés < 14 jours"], ["30", "Importés < 30 jours"], ["90", "Importés < 90 jours"]] as const;
const TEL_LABEL: Record<string, string> = { ok: "Numéro valide", none: "Sans numéro", bad: "Numéro signalé faux", enrich: "À enrichir" };
const ACT_LABEL: Record<string, string> = { recent: "Interaction < 30 j", "30": "Sans interaction depuis 30 j", never: "Jamais d'interaction" };
const PAGE = 100;
const LI = <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect width="24" height="24" rx="4" fill="#0a66c2" /><path fill="#fff" d="M7.1 9.5h2.3V17H7.1zM8.2 6.2a1.3 1.3 0 110 2.6 1.3 1.3 0 010-2.6zM10.9 9.5h2.2v1c.3-.6 1.1-1.2 2.3-1.2 2.4 0 2.9 1.6 2.9 3.7V17H16v-3.5c0-.8 0-1.9-1.2-1.9s-1.3.9-1.3 1.8V17h-2.3z" /></svg>;

/** Les 4 états d'un téléphone pour le filtre « Tous téléphones » (repris de l'artefact). */
function telStates(r: ContactRow): string[] {
  const has = !!r.te, out: string[] = [];
  if (has && !r.badTe) out.push("ok"); if (!has) out.push("none"); if (r.badTe) out.push("bad"); if (!(has && !r.badTe)) out.push("enrich");
  return out;
}
const daysAgo = (iso: string) => Math.floor((Date.now() - new Date(iso + "T12:00:00Z").getTime()) / 86_400_000);
const actState = (r: ContactRow) => (!r.last ? "never" : daysAgo(r.last) <= 30 ? "recent" : "30");
const liUrl = (u: string) => (/^https?:\/\//.test(u) ? u : "https://" + u.replace(/^\/+/, ""));

/**
 * Liste des contacts reprise de l'artefact : sélecteur owner, grande recherche, filtres multi-sélection,
 * puces (key people, ma liste d'appels, statuts), tableau éditable en ligne (prénom, nom, poste, statut,
 * email, téléphone, canal, pays, catégorie), ★ key people, ☎ liste d'appels, sélection + actions groupées.
 */
export default function ContactsList({ cfg, me, initial }: { cfg: Cfg; me: string; initial: { q: string; travel: boolean; nouveau?: boolean; compte?: string } }) {
  const [creating, setCreating] = useState(!!initial.nouveau);
  const { rows, isLoading, error, mutate } = useIndex<ContactRow>("/api/contacts/index");
  const [, start] = useTransition();
  const [owner, setOwner] = useState<Owner>("all");
  useEffect(() => { const o = localStorage.getItem("sb_ct_owner"); if (o === "BL" || o === "PM" || o === "all") setOwner(o); }, []);
  const pickOwner = (o: Owner) => { setOwner(o); localStorage.setItem("sb_ct_owner", o); };
  const [q, setQ] = useState(initial.q); const dq = useDeferredValue(q);
  const [jc, setJc] = useState<string[]>([]); const [ind, setInd] = useState<string[]>([]); const [ac, setAc] = useState<string[]>([]);
  const [co, setCo] = useState<string[]>([]); const [cp, setCp] = useState<string[]>([]); const [ev, setEv] = useState<string[]>([]);
  const [ap, setAp] = useState<string[]>([]); const [tel, setTel] = useState<string[]>([]); const [act, setAct] = useState<string[]>([]);
  const [imp, setImp] = useState(""); const [kp, setKp] = useState(false); const [call, setCall] = useState(false); const [st, setSt] = useState<string[]>([]);
  const [travel, setTravel] = useState(initial.travel); const [city, setCity] = useState("");
  const [sort, setSort] = useState<{ k: SortKey; d: 1 | -1 }>({ k: "a", d: 1 });
  const [limit, setLimit] = useState(PAGE);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState("");
  const flash = (t: string, ms = 3000) => { setMsg(t); setTimeout(() => { setMsg(""); setUndo(null); }, ms); };

  const base = useMemo(() => rows.filter((r) => owner === "all" || r.ao === owner), [rows, owner]);
  const lab = (list: ValueItem[], v: string) => list.find((x) => x.value === v)?.label ?? v;
  const opts = useMemo(() => ({
    jc: countBy(base, (r) => r.jc).map((o) => ({ ...o, label: o.value ? lab(cfg.jc, o.value) : "(sans)" })),
    ind: countBy(base, (r) => r.ind).map((o) => ({ ...o, label: o.value || "(sans)" })),
    ac: countBy(base, (r) => r.an).map((o) => ({ ...o, label: o.value || "(sans)" })).sort((a, b) => a.label.localeCompare(b.label, "fr")),
    co: countBy(base, (r) => r.co).map((o) => ({ ...o, label: o.value || "(sans)" })),
    cp: countBy(base, (r) => r.cp).map((o) => ({ ...o, label: o.value || "(sans)" })),
    ev: countBy(base, (r) => (r.ev.length ? r.ev : [""])).map((o) => ({ ...o, label: o.value ? (cfg.events.find((e) => e.id === o.value)?.label ?? o.value) : "(sans)" })),
    ap: countBy(base, (r) => r.ap).map((o) => ({ ...o, label: o.value ? lab(cfg.ap, o.value) : "Non renseigné" })),
    tel: countBy(base, telStates).map((o) => ({ ...o, label: TEL_LABEL[o.value] ?? o.value })),
    act: countBy(base, actState).map((o) => ({ ...o, label: ACT_LABEL[o.value] ?? o.value })),
    cities: countBy(base, (r) => r.ci).filter((o) => o.value),
  }), [base, cfg]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Filtres hors puces (pour les compteurs des puces) puis puces. */
  const pre = useMemo(() => {
    const words = norm(dq).split(" ").filter(Boolean);
    const since = imp ? new Date(Date.now() - Number(imp) * 86_400_000).toISOString().slice(0, 10) : "";
    const J = new Set(jc), I = new Set(ind), A = new Set(ac), C = new Set(co), P = new Set(cp), E = new Set(ev), AP = new Set(ap), T = new Set(tel), AC = new Set(act);
    return base.filter((r) =>
      (!words.length || words.every((w) => r.s.includes(w))) &&
      (!J.size || J.has(r.jc)) && (!I.size || I.has(r.ind)) && (!A.size || A.has(r.an)) && (!C.size || C.has(r.co)) && (!P.size || P.has(r.cp)) &&
      (!E.size || (r.ev.length ? r.ev.some((e) => E.has(e)) : E.has(""))) && (!AP.size || AP.has(r.ap)) &&
      (!T.size || telStates(r).some((t) => T.has(t))) && (!AC.size || AC.has(actState(r))) &&
      (!since || (r.imp != null && r.imp >= since)) && (!travel || !city || r.ci === city));
  }, [base, dq, jc, ind, ac, co, cp, ev, ap, tel, act, imp, travel, city]);
  const counts = useMemo(() => { const m = new Map<string, number>(); let k = 0, c = 0; for (const r of pre) { m.set(r.st, (m.get(r.st) ?? 0) + 1); if (r.kp) k++; if (r.cl.includes(me)) c++; } return { st: m, kp: k, call: c }; }, [pre, me]);
  const filtered = useMemo(() => {
    const S = new Set(st);
    const L = pre.filter((r) => (!kp || r.kp) && (!call || r.cl.includes(me)) && (!S.size || S.has(r.st)));
    const rank = (s: string) => { const i = cfg.ct.findIndex((v) => v.value === s); return i < 0 ? 99 : i; };
    const val: Record<SortKey, (r: ContactRow) => string | number> = {
      ix: (r) => r.nix, a: (r) => norm(r.an), fn: (r) => norm(r.fn), ln: (r) => norm(r.ln), ti: (r) => norm(r.ti), st: (r) => rank(r.st), em: (r) => norm(r.em),
      ap: (r) => norm(r.ap), co: (r) => norm(r.co), o: (r) => ownerName(r.ao), jc: (r) => norm(r.jc), last: (r) => r.last || "",
    };
    const f = val[sort.k], d = sort.d;
    return L.sort((x, y) => { const a = f(x), b = f(y); if (a < b) return -d; if (a > b) return d; return x.ln.localeCompare(y.ln, "fr") || x.fn.localeCompare(y.fn, "fr"); });
  }, [pre, st, kp, call, me, sort, cfg.ct]);
  const shown = useMemo(() => filtered.slice(0, limit), [filtered, limit]);
  const anyFilter = !!(q || jc.length || ind.length || ac.length || co.length || cp.length || ev.length || ap.length || tel.length || act.length || imp || kp || call || st.length || (travel && city));
  const reset = () => { setQ(""); setJc([]); setInd([]); setAc([]); setCo([]); setCp([]); setEv([]); setAp([]); setTel([]); setAct([]); setImp(""); setKp(false); setCall(false); setSt([]); setCity(""); };

  /** Mise à jour optimiste de l'index puis action serveur. */
  const patch = (id: string, p: Partial<ContactRow>) => mutate((d) => d && { ...d, rows: d.rows.map((x) => (x.id === id ? { ...x, ...p } : x)) }, { revalidate: false });
  const edit = (r: ContactRow, field: SheetField, value: string, p: Partial<ContactRow>) => { patch(r.id, p); start(async () => { const res = await setContactField(r.id, field, value); if (!res.ok) flash(res.error); mutate(); }); };
  const onStar = (r: ContactRow) => { patch(r.id, { kp: !r.kp }); start(async () => { await toggleKeyPeople(r.id); mutate(); }); };
  const onCall = (r: ContactRow) => { const on = r.cl.includes(me); patch(r.id, { cl: on ? r.cl.filter((o) => o !== me) : [...r.cl, me] }); start(async () => { await toggleCallList(r.id); mutate(); }); };
  const bulkStatus = (status: string) => { if (!status) return; const ids = [...sel]; mutate((d) => d && { ...d, rows: d.rows.map((x) => (sel.has(x.id) ? { ...x, st: status } : x)) }, { revalidate: false }); start(async () => { const res = await setStatusMany(ids, status); flash(res.ok ? `${res.n ?? 0} contact${(res.n ?? 0) > 1 ? "s" : ""} passé${(res.n ?? 0) > 1 ? "s" : ""} en « ${lab(cfg.ct, status)} »` : res.error); mutate(); }); setSel(new Set()); };
  const bulkCall = (on: boolean) => { const ids = [...sel]; mutate((d) => d && { ...d, rows: d.rows.map((x) => (sel.has(x.id) ? { ...x, cl: on ? [...new Set([...x.cl, me])] : x.cl.filter((o) => o !== me) } : x)) }, { revalidate: false }); start(async () => { const res = await setCallListMany(ids, on); flash(res.ok ? `${res.n ?? 0} contact${(res.n ?? 0) > 1 ? "s" : ""} ${on ? "ajouté" : "retiré"}${(res.n ?? 0) > 1 ? "s" : ""} ${on ? "à" : "de"} ma liste d'appels` : res.error); mutate(); }); setSel(new Set()); };
  const toggleSel = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  // Suppression en bloc (réservée à Boris) : logique, annulable depuis le message
  const [undo, setUndo] = useState<string | null>(null);
  const bulkDelete = () => {
    const ids = [...sel]; if (!ids.length || !confirm(`Supprimer ${ids.length} contact${ids.length > 1 ? "s" : ""} ? Leurs notes (dont ils sont les seuls participants), entrées de cold call et brouillons sont supprimés avec eux. Suppression logique, annulable juste après.`)) return;
    mutate((d) => d && { ...d, rows: d.rows.filter((x) => !sel.has(x.id)) }, { revalidate: false }); setSel(new Set());
    start(async () => { const r = await bulkDeleteContacts(ids); if (!r.ok) { flash(r.error); mutate(); return; } setUndo(r.batchId); flash(`${r.contacts} contact${r.contacts > 1 ? "s" : ""} supprimé${r.contacts > 1 ? "s" : ""}${r.interactions ? ` · ${r.interactions} note${r.interactions > 1 ? "s" : ""}` : ""}`, 15000); mutate(); });
  };
  const undoDelete = () => { const b = undo; if (!b) return; setUndo(null); start(async () => { const r = await undoBulkDelete(b); flash(r.ok ? "Suppression annulée" : r.error); mutate(); }); };
  const allSel = shown.length > 0 && shown.every((r) => sel.has(r.id));
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const th = (k: SortKey, label: string, title?: string) => (
    <button type="button" className="flex items-center gap-1 whitespace-nowrap text-left font-semibold hover:text-[var(--green)]" title={title} onClick={() => setSort((s) => ({ k, d: s.k === k ? (s.d === 1 ? -1 : 1) : (k === "ix" || k === "last" ? -1 : 1) }))}>
      {label}{sort.k === k && <span className="text-[9px] opacity-80">{sort.d === 1 ? "▲" : "▼"}</span>}
    </button>
  );

  return (
    <div className="flex flex-col">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="sr-only">Contacts <span>{isLoading && !rows.length ? "…" : `${filtered.length.toLocaleString("fr-FR")} / ${base.length.toLocaleString("fr-FR")}`}</span></h1>
        <span className="flex-1" />
        <span className="seg" title="Filtrer par owner du compte">
          {([["all", "Tous"], ["BL", "Boris"], ["PM", "Paul"]] as [Owner, string][]).map(([k, l]) => <button key={k} type="button" className={owner === k ? "on" : ""} aria-pressed={owner === k} onClick={() => pickOwner(k)}>{l}</button>)}
        </span>
        <span className="flex flex-1 flex-wrap justify-end gap-2">
          <button type="button" className={`btn ${travel ? "border-[var(--green)] bg-[var(--green-soft)] text-[var(--green-dark)]" : ""}`} title="Préparer un déplacement : contacts d'une ville" onClick={() => { setTravel(!travel); if (travel) setCity(""); }}>✈ Mode déplacement{travel && " ✕"}</button>
          <button type="button" className="btn-primary" onClick={() => setCreating(true)}>+ Nouveau contact</button>
        </span>
      </div>
      {creating && <NewContactModal cfg={cfg} accountId={initial.compte || undefined} onClose={() => setCreating(false)} onCreated={() => mutate()} />}
      <div className="bigsearch">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" strokeLinecap="round" /></svg>
        <input type="search" placeholder="Rechercher un contact : nom, compte, poste, email…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un contact" />
      </div>
      <div className="card p-0">
        <div className="flex flex-wrap items-center gap-2 px-4 pt-3.5">
          <MultiSelect label="Catégorie" allLabel="Toutes catégories" unit="catégories" options={opts.jc} value={jc} onChange={setJc} />
          <MultiSelect label="Industrie" allLabel="Toutes industries" unit="industries" options={opts.ind} value={ind} onChange={setInd} />
          <MultiSelect label="Compte" allLabel="Tous comptes" unit="comptes" options={opts.ac} value={ac} onChange={setAc} width="w-72" />
          <MultiSelect label="Pays" allLabel="Tous pays" unit="pays" options={opts.co} value={co} onChange={setCo} />
          <MultiSelect label="Campagne" allLabel="Toutes campagnes" unit="campagnes" options={opts.cp} value={cp} onChange={setCp} width="w-72" />
          <MultiSelect label="Événement" allLabel="Tous événements" unit="événements" options={opts.ev} value={ev} onChange={setEv} width="w-80" />
          <MultiSelect label="Approche" allLabel="Toutes approches" unit="approches" options={opts.ap} value={ap} onChange={setAp} />
          <MultiSelect label="Téléphone" allLabel="Tous téléphones" unit="états" options={opts.tel} value={tel} onChange={setTel} />
          <MultiSelect label="Activité" allLabel="Toute activité" unit="activités" options={opts.act} value={act} onChange={setAct} />
          <select className="msbtn" value={imp} onChange={(e) => setImp(e.target.value)} aria-label="Importés récemment">
            <option value="">Toutes dates d&apos;import</option>{IMPORT_WINDOWS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          {travel && (
            <select className="msbtn" value={city} onChange={(e) => setCity(e.target.value)} aria-label="Ville">
              <option value="">Toutes les villes</option>{opts.cities.map((c) => <option key={c.value} value={c.value}>{c.value} ({c.count})</option>)}
            </select>
          )}
          {anyFilter && <button type="button" className="btn-sm border-0 bg-transparent" onClick={reset}>Effacer les filtres</button>}
        </div>
        <div className="flex flex-wrap gap-1.5 px-4 pb-3 pt-2.5">
          <button type="button" className={`chip ${kp ? "on" : ""}`} title="N'afficher que les key people" onClick={() => setKp(!kp)}>★ Key people<span className="c">{counts.kp}</span></button>
          <button type="button" className={`chip ${call ? "on" : ""}`} title="Contacts dans ma liste d'appels" onClick={() => setCall(!call)}><PhoneIcon size={12} /> Ma liste d&apos;appels<span className="c">{counts.call}</span></button>
          {cfg.ct.map((s) => <button key={s.value} type="button" className={`chip ${st.includes(s.value) ? "on-navy" : ""}`} onClick={() => setSt(st.includes(s.value) ? st.filter((x) => x !== s.value) : [...st, s.value])}>{s.label}<span className="c">{(counts.st.get(s.value) ?? 0).toLocaleString("fr-FR")}</span></button>)}
        </div>
        {(sel.size > 0 || msg) && (
          <div className="mx-4 mb-3 flex flex-wrap items-center gap-2 rounded-[10px] bg-[var(--navy)] px-3 py-2 text-[13px] text-white">
            {sel.size > 0 ? <>
              <b>{sel.size} sélectionné{sel.size > 1 ? "s" : ""}</b><span className="flex-1" />
              <label className="text-xs">Passer en</label>
              <select className="os w-auto" aria-label="Nouveau statut" value="" onChange={(e) => bulkStatus(e.target.value)}><option value="">Choisir un statut…</option>{cfg.ct.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
              <button type="button" className="btn-sm border-[var(--green)] bg-[var(--green)] text-white" onClick={() => bulkCall(true)}><PhoneIcon size={12} /> Ajouter à ma liste d&apos;appels</button>
              <button type="button" className="btn-sm bg-white text-[var(--navy)]" onClick={() => bulkCall(false)}>Retirer de ma liste</button>
              <button type="button" className="btn-sm bg-white text-[var(--navy)]" onClick={() => setSel(new Set())}>Désélectionner</button>
              {me === "BL" && <button type="button" className="btn-sm border-[var(--red)] bg-[var(--red)] text-white" onClick={bulkDelete}>Supprimer</button>}
            </> : <span>{msg}{undo && <button type="button" className="ml-3 underline" onClick={undoDelete}>Annuler la suppression</button>}</span>}
            {sel.size > 0 && msg && <span className="basis-full text-xs opacity-80">{msg}</span>}
          </div>
        )}
        {error && <p className="mx-4 mb-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">Chargement impossible : {String(error.message)}</p>}
        <div className="px-4 pb-4">
          {filtered.length || isLoading ? (
            <>
              <div className="overflow-x-auto rounded-[10px] border border-[var(--line)]">
                <table className="ctable w-full min-w-[1500px] border-collapse text-sm">
                  <thead><tr>
                    <th className="w-8"><input type="checkbox" className="accent-[var(--green)]" checked={allSel} aria-label="Tout sélectionner sur la page" onChange={() => setSel(allSel ? new Set() : new Set(shown.map((r) => r.id)))} /></th>
                    <th>{th("ix", "Interactions", "Key people, liste d'appels, historique et nouvelle interaction")}</th>
                    <th>{th("a", "Compte")}</th><th>{th("fn", "Prénom")}</th><th>{th("ln", "Nom")}</th><th className="w-8" title="LinkedIn">in</th>
                    <th>{th("ti", "Poste")}</th><th>{th("st", "Statut")}</th><th>{th("em", "Email")}</th><th>Téléphone</th>
                    <th>{th("ap", "Canal d'approche")}</th><th>{th("co", "Pays")}</th><th>{th("o", "Owner")}</th><th>{th("jc", "Catégorie")}</th><th>{th("last", "Dernier contact")}</th>
                  </tr></thead>
                  <tbody>
                    {shown.map((r) => {
                      const inList = r.cl.includes(me); const name = `${r.fn} ${r.ln}`.trim();
                      return (
                        <tr key={r.id} className={`cursor-pointer ${sel.has(r.id) ? "sel" : ""} ${r.nix ? "hasix" : ""}`} onClick={() => openContact(r.id)}>
                          <td onClick={stop}><input type="checkbox" className="accent-[var(--green)]" checked={sel.has(r.id)} onChange={() => toggleSel(r.id)} aria-label={`Sélectionner ${name}`} /></td>
                          <td onClick={stop}>
                            <span className="flex items-center gap-1 whitespace-nowrap">
                              <button type="button" className={`star ${r.kp ? "on" : ""}`} title="Key people" aria-label={`Key people : ${name}`} aria-pressed={r.kp} onClick={() => onStar(r)}>★</button>
                              <button type="button" className={`telbtn ${inList ? "on" : ""} ${r.badTe && !inList ? "bad" : ""}`} aria-pressed={inList} aria-label="À appeler" title={inList ? "Dans ta liste d'appels · cliquer pour retirer" : r.badTe ? "Numéro signalé faux · ajouter à ta liste d'appels" : "Ajouter à ta liste d'appels"} onClick={() => onCall(r)}>
                                <PhoneIcon />
                              </button>
                              <button type="button" className={`ixbtn ${r.nix ? "has" : ""}`} title="Historique et nouvelle interaction" aria-label={`Interactions de ${name}`} onClick={() => openContact(r.id, { focusNew: true })}>
                                <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M12 7v5l3 2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                                {r.nix ? <b>{r.nix}</b> : null}<span className="plus">+</span>
                              </button>
                            </span>
                          </td>
                          <td><Link href={`/comptes/${r.a}`} className="whitespace-nowrap text-[var(--navy)] underline decoration-[#c3ccd8] underline-offset-2 hover:decoration-[var(--navy)]" onClick={stop}>{r.an}</Link></td>
                          <td className="ed" onClick={stop}><Txt value={r.fn} label="Prénom" cls="name" width={105} onCommit={(v) => edit(r, "firstName", v, { fn: v })} /></td>
                          <td className="ed" onClick={stop}><Txt value={r.ln} label="Nom" cls="name" width={125} onCommit={(v) => edit(r, "lastName", v, { ln: v })} /></td>
                          <td className="px-1" onClick={stop}>{r.li && <a className="inline-flex" href={liUrl(r.li)} target="_blank" rel="noopener noreferrer" title="Ouvrir le profil LinkedIn" aria-label={`LinkedIn de ${name}`}>{LI}</a>}</td>
                          <td className="ed" onClick={stop}><Txt value={r.ti} label="Poste" width={220} onCommit={(v) => edit(r, "title", v, { ti: v })} /></td>
                          <td onClick={stop}><PillSelect value={r.st} list={cfg.ct} label="Statut" onChange={(v) => edit(r, "status", v, { st: v })} /></td>
                          <td className="ed" onClick={stop}><span className="flex items-center gap-0.5"><Txt value={r.em} label="Email" type="email" width={200} cls={r.badEm ? "bad" : ""} onCommit={(v) => edit(r, "email", v, { em: v })} /><button type="button" className="fe" disabled title="Trouver l'email (FullEnrich, à venir)" aria-label="Trouver l'email">✦</button></span></td>
                          <td className="ed" onClick={stop}><span className="flex items-center gap-0.5"><Txt value={r.te} label="Téléphone" width={125} cls={r.badTe ? "bad" : ""} title={r.badTe ? "Numéro signalé faux" : r.te ? `Appeler ${r.te}` : ""} onCommit={(v) => edit(r, "phone", v, { te: v })} />{r.te && <a className="fe" href={`tel:${telHref(r.te)}`} title="Appeler" aria-label={`Appeler ${name}`}>☎</a>}<button type="button" className="fe" disabled title="Trouver le numéro (FullEnrich, à venir)" aria-label="Trouver le numéro">✦</button></span></td>
                          <td onClick={stop}><PillSelect value={r.ap} list={cfg.ap} label="Canal d'approche" empty="Non renseigné" onChange={(v) => edit(r, "approachChannel", v, { ap: v })} /></td>
                          <td className="ed" onClick={stop}><Txt value={travel && r.ci ? r.ci : r.co} label={travel && r.ci ? "Ville" : "Pays"} width={105} onCommit={(v) => (travel && r.ci ? edit(r, "city", v, { ci: v }) : edit(r, "country", v, { co: v }))} /></td>
                          <td className="muted whitespace-nowrap">{ownerName(r.ao)}</td>
                          <td className="ed" onClick={stop}>
                            <select className="ci" style={{ width: 110 }} aria-label="Catégorie" value={r.jc} onChange={(e) => edit(r, "jobCategory", e.target.value, { jc: e.target.value })}>
                              <option value="">—</option>{(cfg.jc.some((x) => x.value === r.jc) || !r.jc ? cfg.jc : [{ value: r.jc, label: r.jc }, ...cfg.jc]).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                            </select>
                          </td>
                          <td className="muted whitespace-nowrap">{r.last ? <span title={`${fmtDate(r.last)} · ${r.lastSrc}`}>{relDate(r.last)}</span> : ""}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="muted mt-2 flex flex-wrap items-center gap-2 text-xs">
                {Math.min(limit, filtered.length).toLocaleString("fr-FR")} sur {filtered.length.toLocaleString("fr-FR")} contacts{filtered.length > limit && <button type="button" className="btn-sm" onClick={() => setLimit(limit + 300)}>Afficher plus</button>}
                <span className="ml-auto">Aujourd&apos;hui : {fmtDate(todayISO())}</span>
              </div>
            </>
          ) : (
            <div className="muted py-10 text-center text-sm"><b className="block text-[var(--ink)]">Aucun contact ne correspond</b>Élargissez les filtres ou changez d&apos;owner.</div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Champ texte éditable en ligne : enregistre au blur / Entrée, Échap annule. */
function Txt({ value, label, width, onCommit, cls = "", type = "text", title }: { value: string; label: string; width: number; onCommit: (v: string) => void; cls?: string; type?: string; title?: string }) {
  // un input texte perd les retours à la ligne (numéros multiples de l'import) : on compare à la valeur sur une ligne
  const base = value.replace(/[\r\n]+/g, " ").trim();
  const [v, setV] = useState(base);
  useEffect(() => { setV(base); }, [base]);
  const commit = () => { const t = v.trim(); if (t !== base) onCommit(t); else setV(base); };
  return <input className={`ci ${cls}`} type={type} style={{ width }} value={v} aria-label={label} title={title ?? (value || undefined)} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setV(value); (e.target as HTMLInputElement).blur(); } }} />;
}

/** Sélecteur en pastille colorée (statut, canal d'approche). */
function PillSelect({ value, list, label, empty, onChange }: { value: string; list: ValueItem[]; label: string; empty?: string; onChange: (v: string) => void }) {
  const it = list.find((v) => v.value === value);
  const opts = it || !value ? list : [{ value, label: value, color: "s-grey", isSystem: false }, ...list];
  return (
    <select className={`ps ${it?.color ?? "s-grey"}`} style={{ width: "auto", maxWidth: 190 }} value={value} aria-label={label} onChange={(e) => onChange(e.target.value)}>
      {empty !== undefined && <option value="">{empty}</option>}
      {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}
