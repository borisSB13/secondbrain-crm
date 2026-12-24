"use client";
import { useEffect, useMemo, useState, useDeferredValue, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { norm } from "@sbcrm/core";
import type { AccountRow } from "@/lib/queries/accounts";
import type { ValueItem } from "@/lib/config";
import { useIndex, countBy } from "@/components/useIndex";
import { bulkDeleteAccounts, undoBulkDelete } from "@/app/actions/admin";
import MultiSelect from "@/components/MultiSelect";
import NewAccountModal from "@/components/NewAccountModal";
import ValuePicker from "@/components/ValuePicker";
import type { Column } from "@/components/VirtualTable";
import { relDate, fmtDate, ownerName } from "@/lib/format";
import { setAccountField, type InlineField } from "@/app/actions/accounts";

type SortKey = "n" | "em" | "ind" | "st" | "crm" | "nba" | "rfp" | "cnt" | "last" | "co" | "o";
type Owner = "all" | "BL" | "PM";
const DEF_IND_EXCL = ["CDMO", "CRO"];
const fmtN = (n: number | null | undefined) => (n == null ? "" : n.toLocaleString("fr-FR"));

/** Vue liste des comptes, reprise de l'artefact : sélecteur owner, KPI, grande recherche, filtres, puces de statut, tableau éditable en ligne. */
export default function AccountsList({ cfg, nouveau, me = "" }: { cfg: { acc: ValueItem[]; users: { code: string; name: string }[] }; nouveau?: boolean; me?: string }) {
  const router = useRouter();
  const [creating, setCreating] = useState(!!nouveau);
  const { rows, isLoading, error, mutate } = useIndex<AccountRow>("/api/accounts/index");
  const [, start] = useTransition();
  const [owner, setOwner] = useState<Owner>("all");
  useEffect(() => { const o = localStorage.getItem("sb_acc_owner"); if (o === "BL" || o === "PM") setOwner(o); }, []);
  const pickOwner = (o: Owner) => { setOwner(o); localStorage.setItem("sb_acc_owner", o); };
  const [q, setQ] = useState(""); const dq = useDeferredValue(q);
  const [co, setCo] = useState<string[]>([]); const [indX, setIndX] = useState<string[]>(DEF_IND_EXCL); const [crm, setCrm] = useState<string[]>([]);
  const [st, setSt] = useState<string[]>([]); const [top, setTop] = useState(false);
  const [sort, setSort] = useState<{ k: SortKey; d: 1 | -1 }>({ k: "em", d: -1 });
  const [limit, setLimit] = useState(150);
  const isDefault = !q && !co.length && !crm.length && indX.length === DEF_IND_EXCL.length && DEF_IND_EXCL.every((x) => indX.includes(x)) && !st.length && !top;
  const reset = () => { setQ(""); setCo([]); setIndX(DEF_IND_EXCL); setCrm([]); setSt([]); setTop(false); };

  const base = useMemo(() => rows.filter((r) => owner === "all" || r.o === owner), [rows, owner]);
  const rank = (s: string) => cfg.acc.findIndex((v) => v.value === s);
  const stLabel = (s: string) => cfg.acc.find((v) => v.value === s)?.label ?? s;
  const kpi = useMemo(() => {
    let nct = 0, rdv = 0, touched = 0;
    for (const a of base) { nct += a.nc; rdv += a.rdv; touched += a.touched; }
    return { n: base.length, met: base.filter((a) => rank(a.st) >= 1).length, pipe: base.filter((a) => a.st === "3. Pipe").length, cust: base.filter((a) => a.st === "5. Customer").length, nct, rdv, touched };
  }, [base, cfg]); // eslint-disable-line react-hooks/exhaustive-deps
  const opts = useMemo(() => ({
    co: countBy(base, (r) => r.co), ind: countBy(base, (r) => r.ind), crm: countBy(base, (r) => r.crm),
    pick: { ind: countBy(rows, (r) => r.ind), crm: countBy(rows, (r) => r.crm), nba: countBy(rows, (r) => r.nba), rfp: countBy(rows, (r) => r.rfp) },
  }), [rows, base]);
  const stCount = useMemo(() => { const m = new Map<string, number>(); for (const a of base) m.set(a.st, (m.get(a.st) ?? 0) + 1); return m; }, [base]);

  const filtered = useMemo(() => {
    const nq = norm(dq).trim();
    const C = new Set(co), X = new Set(indX), R = new Set(crm), S = new Set(st);
    const L = base.filter((r) => (!C.size || C.has(r.co)) && !X.has(r.ind) && (!R.size || R.has(r.crm)) && (!S.size || S.has(r.st)) && (!top || r.t) && (!nq || r.s.includes(nq)));
    const val: Record<SortKey, (a: AccountRow) => string | number> = {
      n: (a) => norm(a.n), em: (a) => a.em ?? 0, ind: (a) => norm(a.ind), st: (a) => rank(a.st), crm: (a) => norm(a.crm), nba: (a) => norm(a.nba), rfp: (a) => norm(a.rfp),
      cnt: (a) => a.nc, last: (a) => a.last || "", co: (a) => norm(a.r + a.co), o: (a) => ownerName(a.o),
    };
    const f = val[sort.k], d = sort.d;
    return L.sort((x, y) => { const a = f(x), b = f(y); if (a < b) return -d; if (a > b) return d; return (y.em ?? 0) - (x.em ?? 0) || x.n.localeCompare(y.n, "fr"); });
  }, [base, dq, co, indX, crm, st, top, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => filtered.slice(0, limit), [filtered, limit]);
  // Sélection et suppression en bloc (réservées à Boris) : logique, annulable depuis le message
  const canBulk = me === "BL";
  const [sel, setSel] = useState<Set<string>>(new Set()); const [msg, setMsg] = useState(""); const [undo, setUndo] = useState<string | null>(null);
  const flash = (t: string, ms = 3000) => { setMsg(t); setTimeout(() => { setMsg(""); setUndo(null); }, ms); };
  const toggleSel = (id: string) => setSel((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allSel = shown.length > 0 && shown.every((r) => sel.has(r.id));
  const bulkDelete = () => {
    const ids = [...sel]; const nct = rows.filter((r) => sel.has(r.id)).reduce((n, r) => n + r.nc, 0);
    if (!ids.length || !confirm(`Supprimer ${ids.length} compte${ids.length > 1 ? "s" : ""} et ${nct} contact${nct > 1 ? "s" : ""} rattaché${nct > 1 ? "s" : ""} ? Notes, deals et entrées de cold call sont supprimés avec eux. Suppression logique, annulable juste après.`)) return;
    mutate((d) => d && { ...d, rows: d.rows.filter((x) => !sel.has(x.id)) }, { revalidate: false }); setSel(new Set());
    start(async () => { const r = await bulkDeleteAccounts(ids); if (!r.ok) { flash(r.error); mutate(); return; } setUndo(r.batchId); flash(`${r.accounts} compte${r.accounts > 1 ? "s" : ""}, ${r.contacts} contact${r.contacts > 1 ? "s" : ""}, ${r.interactions} note${r.interactions > 1 ? "s" : ""}, ${r.deals} deal${r.deals > 1 ? "s" : ""} supprimés`, 15000); mutate(); });
  };
  const undoDelete = () => { const b = undo; if (!b) return; setUndo(null); start(async () => { const r = await undoBulkDelete(b); flash(r.ok ? "Suppression annulée" : r.error); mutate(); }); };

  /** Édition en ligne : mise à jour optimiste de l'index, puis action serveur et rafraîchissement. */
  const edit = (r: AccountRow, field: InlineField, value: string | boolean | number | null, patch: Partial<AccountRow>) => {
    mutate((d) => d && { ...d, rows: d.rows.map((x) => (x.id === r.id ? { ...x, ...patch } : x)) }, { revalidate: false });
    start(() => { setAccountField(r.id, field, value).then(() => mutate()); });
  };
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const th = (k: SortKey, label: string, title?: string) => (
    <button type="button" className="flex w-full items-center gap-1 whitespace-nowrap text-left font-medium hover:text-[var(--green)]" title={title} onClick={() => setSort((s) => ({ k, d: s.k === k ? (s.d === 1 ? -1 : 1) : (k === "n" || k === "ind" || k === "st" || k === "crm" || k === "nba" || k === "rfp" || k === "co" || k === "o" ? 1 : -1) }))}>
      {label}{sort.k === k && <span className="text-[9px] opacity-80">{sort.d === 1 ? "▲" : "▼"}</span>}
    </button>
  );

  const columns: Column<AccountRow>[] = [
    ...(canBulk ? [{ key: "sel", header: <input type="checkbox" className="accent-[var(--green)]" checked={allSel} aria-label="Tout sélectionner sur la page" onChange={() => setSel(allSel ? new Set() : new Set(shown.map((r) => r.id)))} />, width: "30px", cell: (r: AccountRow) => <input type="checkbox" className="accent-[var(--green)]" checked={sel.has(r.id)} onClick={stop} onChange={() => toggleSel(r.id)} aria-label={`Sélectionner ${r.n}`} /> } satisfies Column<AccountRow>] : []),
    { key: "t", header: "", width: "30px", cell: (r) => <button type="button" className={`star ${r.t ? "on" : ""}`} title="Top target" aria-label="Top target" aria-pressed={r.t} onClick={(e) => { stop(e); edit(r, "isTarget", !r.t, { t: !r.t }); }}>★</button> },
    { key: "n", header: th("n", "Compte"), width: "minmax(170px,1.3fr)", cell: (r) => <Link href={`/comptes/${r.id}`} className="whitespace-nowrap font-medium text-[var(--navy)] hover:underline" title={r.n} onClick={stop}>{r.n}{r.stub && !r.d && <span className="pill pill-warn ml-1.5 align-middle" title="Compte créé à partir des contacts, à qualifier">à qualifier</span>}</Link> },
    { key: "em", header: th("em", "Employés"), width: "92px", className: "text-right", cell: (r) => <EmployeesCell value={r.em} onCommit={(v) => edit(r, "employees", v, { em: v })} /> },
    { key: "ind", header: th("ind", "Industrie"), width: "minmax(120px,1fr)", cell: (r) => <span onClick={stop}><ValuePicker label="Industrie" value={r.ind} options={opts.pick.ind} closed onChange={(v) => edit(r, "industry", v, { ind: v })} /></span> },
    { key: "st", header: th("st", "Statut"), width: "128px", cell: (r) => <StatusSelect value={r.st} list={cfg.acc} onChange={(v) => edit(r, "status", v, { st: v })} /> },
    { key: "crm", header: th("crm", "CRM"), width: "minmax(120px,1fr)", cell: (r) => <span onClick={stop}><ValuePicker label="CRM" value={r.crm} options={opts.pick.crm} onChange={(v) => edit(r, "crmInPlace", v, { crm: v })} /></span> },
    { key: "nba", header: th("nba", "NBA"), width: "minmax(100px,.9fr)", cell: (r) => <span onClick={stop}><ValuePicker label="NBA" value={r.nba} options={opts.pick.nba} onChange={(v) => edit(r, "nbaTool", v, { nba: v })} /></span> },
    { key: "rfp", header: th("rfp", "Tender", "Solution tender (colonne RFP)"), width: "minmax(100px,.9fr)", cell: (r) => <span onClick={stop}><ValuePicker label="Tender" value={r.rfp} options={opts.pick.rfp} onChange={(v) => edit(r, "rfpTool", v, { rfp: v })} /></span> },
    { key: "cnt", header: th("cnt", "Contacts"), width: "100px", className: "text-right", cell: (r) => <span className="whitespace-nowrap">{r.nc}{r.rdv ? <span className="pill pill-ok ml-1.5">{r.rdv} RDV</span> : null}</span> },
    { key: "last", header: th("last", "Dernière interaction"), width: "130px", cell: (r) => r.last ? <span className="muted whitespace-nowrap" title={`${fmtDate(r.last)} · ${r.lastSrc}`}>{relDate(r.last)}</span> : null },
    { key: "co", header: th("co", "Région"), width: "minmax(100px,.9fr)", cell: (r) => <span className="whitespace-nowrap">{r.r}{r.co && r.co !== r.r && <span className="muted"> · {r.co}</span>}</span> },
    { key: "o", header: th("o", "Owner"), width: "110px", cell: (r) => <select className={`os ${r.o ? "" : "none"}`} style={{ width: "auto", minWidth: 96 }} value={r.o} aria-label="Owner" onClick={stop} onChange={(e) => edit(r, "ownerCode", e.target.value, { o: e.target.value })}>{cfg.users.map((u) => <option key={u.code} value={u.code}>{u.name}</option>)}<option value="">Non attribué</option></select> },
  ];

  return (
    <div className="flex flex-col">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="sr-only">Comptes</h1>
        <span className="flex-1" />
        <span className="seg" title="Filtrer par owner du compte">
          {([["all", "Tous"], ["BL", "Boris"], ["PM", "Paul"]] as [Owner, string][]).map(([k, l]) => <button key={k} type="button" className={owner === k ? "on" : ""} aria-pressed={owner === k} onClick={() => pickOwner(k)}>{l}</button>)}
        </span>
        <span className="flex flex-1 justify-end"><button type="button" className="btn-primary" onClick={() => setCreating(true)}>+ Nouveau compte</button></span>
      </div>
      {creating && <NewAccountModal cfg={cfg} onClose={() => setCreating(false)} onCreated={() => mutate()} />}
      <div className="kpis">
        <div className="kpi accent"><div className="lab">Comptes</div><div className="val">{isLoading && !rows.length ? "…" : fmtN(kpi.n)}</div><div className="det">{kpi.met} rencontrés au moins une fois</div></div>
        <div className="kpi"><div className="lab">En pipe</div><div className="val">{kpi.pipe}</div><div className="det">{kpi.cust} client{kpi.cust > 1 ? "s" : ""}</div></div>
        <div className="kpi"><div className="lab">Contacts</div><div className="val">{fmtN(kpi.nct)}</div><div className="det">{fmtN(kpi.touched)} approchés</div></div>
        <div className="kpi"><div className="lab">RDV confirmés</div><div className="val">{kpi.rdv}</div><div className="det">{kpi.touched ? Math.round((kpi.rdv / kpi.touched) * 1000) / 10 : 0} % des contacts approchés</div></div>
      </div>
      <div className="bigsearch">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" strokeLinecap="round" /></svg>
        <input type="search" placeholder="Rechercher un compte, un pays, une industrie, une solution (CRM, NBA, tender)…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un compte" />
      </div>
      <div className="card p-0">
        <div className="flex flex-wrap items-center gap-2 px-4 pt-3.5">
          <MultiSelect label="Pays" allLabel="Tous pays" unit="pays" options={opts.co} value={co} onChange={setCo} />
          <MultiSelect label="Industrie" allLabel="Toutes industries" unit="industries" mode="exc" options={opts.ind} value={indX} onChange={setIndX} />
          <MultiSelect label="CRM" allLabel="Tous CRM" unit="CRM" options={opts.crm} value={crm} onChange={setCrm} />
          <label className="toggle"><input type="checkbox" className="accent-[var(--green)]" checked={top} onChange={(e) => setTop(e.target.checked)} /> Top targets</label>
          {!isDefault && <button type="button" className="btn-sm border-0 bg-transparent" onClick={reset}>Réinitialiser les filtres</button>}
        </div>
        <div className="flex flex-wrap gap-1.5 px-4 pb-3 pt-2.5">
          {cfg.acc.map((s) => <button key={s.value} type="button" className={`chip ${st.includes(s.value) ? "on-navy" : ""}`} onClick={() => setSt(st.includes(s.value) ? st.filter((x) => x !== s.value) : [...st, s.value])}>{stLabel(s.value)}<span className="c">{stCount.get(s.value) ?? 0}</span></button>)}
        </div>
        {(sel.size > 0 || msg) && (
          <div className="mx-4 mb-3 flex flex-wrap items-center gap-2 rounded-[10px] bg-[var(--navy)] px-3 py-2 text-[13px] text-white">
            {sel.size > 0 ? <><b>{sel.size} sélectionné{sel.size > 1 ? "s" : ""}</b><span className="flex-1" /><button type="button" className="btn-sm bg-white text-[var(--navy)]" onClick={() => setSel(new Set())}>Désélectionner</button><button type="button" className="btn-sm border-[var(--red)] bg-[var(--red)] text-white" onClick={bulkDelete}>Supprimer la sélection</button></>
              : <span>{msg}{undo && <button type="button" className="ml-3 underline" onClick={undoDelete}>Annuler la suppression</button>}</span>}
            {sel.size > 0 && msg && <span className="basis-full text-xs opacity-80">{msg}</span>}
          </div>
        )}
        {error && <p className="mx-4 mb-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">Chargement impossible : {String(error.message)}</p>}
        <div className="px-4 pb-4">
          {filtered.length || isLoading ? (
            <>
              <div className="overflow-x-auto rounded-[10px] border border-[var(--line)]">
                <table className="w-full border-collapse text-sm min-w-[1100px] xl:min-w-0">
                  <thead><tr>{columns.map((c) => <th key={c.key} className={`px-2 py-2.5 ${c.className ?? ""}`} style={{ width: c.width.startsWith("minmax") ? undefined : c.width }}>{c.header}</th>)}</tr></thead>
                  <tbody>
                    {shown.map((r) => (
                      <tr key={r.id} className="cursor-pointer" onClick={() => router.push(`/comptes/${r.id}`)}>
                        {columns.map((c) => <td key={c.key} className={`px-2 py-1 ${c.className ?? ""}`}>{c.cell(r)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="muted mt-2 flex items-center gap-2 text-xs">{Math.min(limit, filtered.length)} sur {filtered.length} comptes{filtered.length > limit && <button type="button" className="btn-sm" onClick={() => setLimit(limit + 300)}>Afficher plus</button>}</div>
            </>
          ) : (
            <div className="muted py-10 text-center text-sm"><b className="block text-[var(--ink)]">Aucun compte ne correspond</b>Modifiez les filtres ou créez un nouveau compte.</div>
          )}
        </div>
      </div>
    </div>
  );
}

function StatusSelect({ value, list, onChange }: { value: string; list: ValueItem[]; onChange: (v: string) => void }) {
  const it = list.find((v) => v.value === value);
  const cls = it?.color ?? "s-grey";
  const opts = it ? list : [{ value, label: value, color: "s-grey", isSystem: false }, ...list];
  return (
    <select className={`ps ${cls}`} style={{ width: "auto", minWidth: 112, maxWidth: 160 }} value={value} aria-label="Statut" onClick={(e) => e.stopPropagation()} onChange={(e) => onChange(e.target.value)}>
      {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

function EmployeesCell({ value, onCommit }: { value: number | null; onCommit: (v: number | null) => void }) {
  const [txt, setTxt] = useState(fmtN(value));
  useEffect(() => { setTxt(fmtN(value)); }, [value]);
  const commit = () => { const digits = txt.replace(/\D/g, ""); const v = digits ? parseInt(digits, 10) : null; if (v !== value) onCommit(v); else setTxt(fmtN(value)); };
  return <input className="ci text-right" inputMode="numeric" aria-label="Employés" value={txt} onClick={(e) => e.stopPropagation()} onChange={(e) => setTxt(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setTxt(fmtN(value)); (e.target as HTMLInputElement).blur(); } }} />;
}
