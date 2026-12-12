"use client";
import { openContact } from "@/components/openContact";
import { useMemo, useState, useTransition, useDeferredValue } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { norm } from "@sbcrm/core";
import type { ContactRow } from "@/lib/queries/contacts";
import type { ValueItem, EventItem } from "@/lib/config";
import { useIndex, countBy } from "@/components/useIndex";
import MultiSelect from "@/components/MultiSelect";
import VirtualTable, { type Column } from "@/components/VirtualTable";
import { Badge, Star } from "@/components/Badge";
import { fmtDate, relDate, ownerName, todayISO } from "@/lib/format";
import { toggleKeyPeople } from "@/app/actions/contacts";
import { toggleCallList } from "@/app/actions/coldcall";

type Cfg = { ct: ValueItem[]; jc: ValueItem[]; ap: ValueItem[]; events: EventItem[]; users: { code: string; name: string }[] };
const IMPORT_WINDOWS = [["", "Tous"], ["7", "7 derniers jours"], ["30", "30 derniers jours"], ["90", "90 derniers jours"]] as const;

export default function ContactsList({ cfg, me, initial }: { cfg: Cfg; me: string; initial: { q: string; travel: boolean } }) {
  const router = useRouter();
  const { rows, isLoading, error, mutate } = useIndex<ContactRow>("/api/contacts/index");
  const [q, setQ] = useState(initial.q); const dq = useDeferredValue(q);
  const [st, setSt] = useState<string[]>([]); const [jc, setJc] = useState<string[]>([]); const [ev, setEv] = useState<string[]>([]);
  const [co, setCo] = useState<string[]>([]); const [cp, setCp] = useState<string[]>([]); const [own, setOwn] = useState<string[]>([]);
  const [kp, setKp] = useState(false); const [imp, setImp] = useState<"" | "7" | "30" | "90">("");
  const [travel, setTravel] = useState(initial.travel); const [city, setCity] = useState("");
  const [, start] = useTransition();

  const opts = useMemo(() => ({
    st: countBy(rows, (r) => r.st).map((o) => ({ ...o, label: cfg.ct.find((v) => v.value === o.value)?.label ?? o.label })),
    jc: countBy(rows, (r) => r.jc).map((o) => ({ ...o, label: cfg.jc.find((v) => v.value === o.value)?.label ?? o.label })),
    ev: countBy(rows, (r) => r.ev).filter((o) => o.value).map((o) => ({ ...o, label: cfg.events.find((e) => e.id === o.value)?.label ?? o.label })),
    co: countBy(rows, (r) => r.co), cp: countBy(rows, (r) => r.cp),
    own: countBy(rows, (r) => r.ao).map((o) => ({ ...o, label: ownerName(o.value) || "(sans)" })),
    cities: countBy(rows, (r) => r.ci).filter((o) => o.value),
  }), [rows, cfg]);

  const filtered = useMemo(() => {
    const nq = norm(dq); const words = nq.split(" ").filter(Boolean);
    const since = imp ? new Date(Date.now() - Number(imp) * 86_400_000).toISOString().slice(0, 10) : "";
    const S = new Set(st), J = new Set(jc), E = new Set(ev), C = new Set(co), P = new Set(cp), O = new Set(own);
    return rows.filter((r) =>
      (!words.length || words.every((w) => r.s.includes(w))) &&
      (!S.size || S.has(r.st)) && (!J.size || J.has(r.jc)) && (!E.size || r.ev.some((e) => E.has(e))) &&
      (!C.size || C.has(r.co)) && (!P.size || P.has(r.cp)) && (!O.size || O.has(r.ao)) && (!kp || r.kp) &&
      (!since || (r.imp != null && r.imp >= since)) && (!travel || !city || r.ci === city),
    ).sort((a, b) => (b.last || "").localeCompare(a.last || "") || a.ln.localeCompare(b.ln, "fr"));
  }, [rows, dq, st, jc, ev, co, cp, own, kp, imp, travel, city]);

  const onStar = (r: ContactRow) => { mutate((d) => d && { ...d, rows: d.rows.map((x) => (x.id === r.id ? { ...x, kp: !x.kp } : x)) }, { revalidate: false }); start(() => { toggleKeyPeople(r.id).then(() => mutate()); }); };

  const onCall = (r: ContactRow) => { const on = r.cl.includes(me); mutate((d) => d && { ...d, rows: d.rows.map((x) => (x.id === r.id ? { ...x, cl: on ? x.cl.filter((o) => o !== me) : [...x.cl, me] } : x)) }, { revalidate: false }); start(() => { toggleCallList(r.id).then(() => mutate()); }); };
  const columns: Column<ContactRow>[] = [
    { key: "kp", header: "", width: "28px", cell: (r) => <span onClick={(e) => e.stopPropagation()}><Star on={r.kp} onClick={() => onStar(r)} /></span> },
    { key: "name", header: "Contact", width: "minmax(180px,1.4fr)", cell: (r) => <div className="truncate"><Link href={`/contacts/${r.id}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>{r.fn} {r.ln}</Link><div className="truncate text-xs text-zinc-500">{r.ti}</div></div> },
    { key: "acc", header: "Compte", width: "minmax(140px,1fr)", cell: (r) => <Link href={`/comptes/${r.a}`} className="link truncate" onClick={(e) => e.stopPropagation()}>{r.an}</Link> },
    { key: "st", header: "Statut", width: "130px", cell: (r) => <Badge value={r.st} list={cfg.ct} /> },
    { key: "jc", header: "Catégorie", width: "120px", cell: (r) => <Badge value={r.jc} list={cfg.jc} /> },
    { key: "co", header: "Pays", width: "90px", cell: (r) => <span className="truncate">{travel && r.ci ? `${r.ci}` : r.co}</span> },
    { key: "ev", header: "Évènements", width: "minmax(100px,0.8fr)", cell: (r) => <span className="truncate text-xs text-zinc-600" title={r.ev.join(" | ")}>{r.ev.map((e) => cfg.events.find((x) => x.id === e)?.label ?? e).join(" · ")}</span> },
    { key: "last", header: "Dernier contact", width: "120px", cell: (r) => r.last ? <span title={`${fmtDate(r.last)} · ${r.lastSrc}`}>{relDate(r.last)} <span className="text-xs text-zinc-400">{r.lastSrc}</span></span> : <span className="text-zinc-400">jamais</span> },
    { key: "act", header: "", width: "110px", className: "flex justify-end gap-1", cell: (r) => (
      <span className="flex gap-1" onClick={(e) => e.stopPropagation()}>
        <button type="button" className={`btn-sm ${r.cl.includes(me) ? "border-[var(--navy)] bg-[var(--navy)] text-white" : r.badTe ? "border-red-300 text-red-600" : ""}`} onClick={() => onCall(r)} aria-pressed={r.cl.includes(me)} aria-label="À appeler" title={r.cl.includes(me) ? "Dans ta liste d'appels · cliquer pour retirer" : r.badTe ? "Numéro signalé faux · ajouter à ta liste d'appels" : "Ajouter à ta liste d'appels"}>☎</button>
        <Link className="btn-sm" href={`/contacts/${r.id}#nouvelle`} title="Interactions · ajouter">{r.nix || "+"}</Link>
      </span>
    ) },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-2 text-xl font-semibold">Contacts <span className="text-sm font-normal text-zinc-500">{isLoading && !rows.length ? "…" : `${filtered.length.toLocaleString("fr-FR")} / ${rows.length.toLocaleString("fr-FR")}`}</span></h1>
        <input className="input w-64" placeholder="Rechercher (nom, email, poste, compte)…" value={q} onChange={(e) => setQ(e.target.value)} />
        <MultiSelect label="Statut" options={opts.st} value={st} onChange={setSt} />
        <MultiSelect label="Catégorie" options={opts.jc} value={jc} onChange={setJc} />
        <MultiSelect label="Évènement" options={opts.ev} value={ev} onChange={setEv} width="w-80" />
        <MultiSelect label="Pays" options={opts.co} value={co} onChange={setCo} />
        <MultiSelect label="Campagne" options={opts.cp} value={cp} onChange={setCp} width="w-72" />
        <MultiSelect label="Propriétaire" options={opts.own} value={own} onChange={setOwn} width="w-40" />
        <button type="button" className={`chip ${kp ? "on" : ""}`} onClick={() => setKp(!kp)}>★ Key people</button>
        <select className="input w-auto py-1" value={imp} onChange={(e) => setImp(e.target.value as typeof imp)} title="Importés dans les X derniers jours">
          {IMPORT_WINDOWS.map(([v, l]) => <option key={v} value={v}>{v ? `Importés · ${l}` : "Importés · tous"}</option>)}
        </select>
        <span className="mx-1 h-5 w-px bg-zinc-300" />
        <button type="button" className={`chip ${travel ? "on" : ""}`} onClick={() => { setTravel(!travel); if (travel) setCity(""); }}>✈ Mode déplacement</button>
        {travel && (
          <select className="input w-auto py-1" value={city} onChange={(e) => setCity(e.target.value)}>
            <option value="">Toutes les villes</option>
            {opts.cities.map((c) => <option key={c.value} value={c.value}>{c.value} ({c.count})</option>)}
          </select>
        )}
        <span className="flex-1" />
        <Link href={`/contacts/nouveau`} className="btn-primary">+ Contact</Link>
        <Link href={`/contacts?me=${me}`} className="hidden" />
      </div>
      {error && <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">Chargement impossible : {String(error.message)}</p>}
      <VirtualTable rows={filtered} columns={columns} rowKey={(r) => r.id} onRowClick={(r) => openContact(r.id)} />
      <p className="text-xs text-zinc-400">Trié par dernier contact. Aujourd'hui : {fmtDate(todayISO())}.</p>
    </div>
  );
}
