"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PIPE_STAGES, STAGE_LOST, STAGE_WON, QUARTERS, pipelineAgg, proba, fmtK, fmtPct, stageIndex, stageInfo, stageLabel, dealStatus, type PipeSettings } from "@sbcrm/core";
import { setDealStage, setDealQuarter, deleteDeal, restoreDeal, savePipelinePrefs, exportPipelineToSheets } from "@/app/actions/pipeline";
import { ownerName } from "@/lib/format";
import type { DealRow, PipePrefs, PipeView } from "@/lib/queries/pipeline";
import DealEditor from "./DealEditor";

type User = { code: string; name: string };
const amount = (d: DealRow) => (d.ps ?? 0) + (d.arr ?? 0);
const qn = (q: string) => (q ? Number(q[1]) : 9);

/** Page Pipeline (§5) : état local optimiste, filtres mémorisés, 3 vues, glisser-déposer, éditeur, toasts avec annulation. */
export default function Pipeline({ me, deals: initial, settings, prefs: initialPrefs, users }: { me: string; deals: DealRow[]; settings: PipeSettings; prefs: PipePrefs; users: User[] }) {
  const router = useRouter(); const [, start] = useTransition();
  const [deals, setDeals] = useState(initial);
  useEffect(() => { setDeals(initial); }, [initial]);
  const [prefs, setPrefsState] = useState(initialPrefs);
  const setPrefs = (p: Partial<PipePrefs>) => { const n = { ...prefs, ...p }; setPrefsState(n); void savePipelinePrefs(n); };
  const [editing, setEditing] = useState<DealRow | "new" | null>(null);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const toastTimer = useRef<number | null>(null);
  const flash = (text: string, undo?: () => void) => { setToast({ text, undo }); if (toastTimer.current) window.clearTimeout(toastTimer.current); toastTimer.current = window.setTimeout(() => setToast(null), undo ? 8000 : 2500); };
  const [busy, setBusy] = useState("");
  const probs = settings.probabilities;
  const curYear = new Date().getFullYear();

  // ⌘Z / Ctrl+Z : annule la dernière action annulable (suppression)
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && toast?.undo && !["INPUT", "TEXTAREA"].includes((e.target as HTMLElement)?.tagName)) { e.preventDefault(); toast.undo(); } };
    document.addEventListener("keydown", key); return () => document.removeEventListener("keydown", key);
  }, [toast]);

  // --- filtres (§5.1)
  const years = (() => { const s = new Set<string>([String(curYear), ...Object.keys(settings.objectives)]); for (const d of deals) if (d.year) s.add(String(d.year)); return [...s].sort(); })();
  const F = deals.filter((d) => {
    if (prefs.year !== "all" && String(d.year ?? "") !== prefs.year) return false;
    if (prefs.owner !== "all" && (prefs.owner === "none" ? d.owner !== "" : d.owner !== prefs.owner)) return false;
    if (prefs.type === "lic" && !((d.arr ?? 0) > 0)) return false;
    if (prefs.type === "ps" && !((d.ps ?? 0) > 0)) return false;
    const st = dealStatus(d.stage);
    if (prefs.status !== "all" && st !== prefs.status) return false;
    return true;
  });
  const notLost = F.filter((d) => d.stage !== STAGE_LOST);
  const agg = pipelineAgg(notLost, probs);
  const won = pipelineAgg(F.filter((d) => d.stage === STAGE_WON), probs);
  const open = F.filter((d) => dealStatus(d.stage) === "open");
  const objective = prefs.year !== "all" ? settings.objectives[prefs.year] : undefined;
  const byQ = QUARTERS.map((q) => pipelineAgg(notLost.filter((d) => d.quarter === q), probs));

  // --- actions
  const patch = (id: string, p: Partial<DealRow>) => setDeals((D) => D.map((d) => (d.id === id ? { ...d, ...p } : d)));
  const moveStage = (d: DealRow, stage: string) => {
    if (d.stage === stage) return;
    patch(d.id, { stage });
    start(async () => { const r = await setDealStage(d.id, stage); if (!r.ok) { patch(d.id, { stage: d.stage }); flash(r.error); } else { flash(`${d.name} → ${stageLabel(stage)}`); router.refresh(); } });
  };
  const moveQuarter = (d: DealRow, quarter: string, year: number) => {
    if (d.quarter === quarter && d.year === year) return;
    patch(d.id, { quarter, year });
    start(async () => { const r = await setDealQuarter(d.id, quarter, year); if (!r.ok) { patch(d.id, { quarter: d.quarter, year: d.year }); flash(r.error); } else { flash(`${d.name} → ${quarter} ${year}`); router.refresh(); } });
  };
  const remove = (d: DealRow) => {
    setDeals((D) => D.filter((x) => x.id !== d.id)); setEditing(null);
    start(async () => {
      const r = await deleteDeal(d.id); if (!r.ok) { setDeals((D) => [d, ...D]); flash(r.error); return; }
      flash("Deal supprimé", () => { setDeals((D) => [d, ...D]); setToast(null); start(async () => { const rr = await restoreDeal(d.id); if (!rr.ok) flash(rr.error); else { flash("Deal rétabli"); router.refresh(); } }); });
      router.refresh();
    });
  };
  const exportSheets = () => { setBusy("sheets"); start(async () => { const r = await exportPipelineToSheets(); setBusy(""); if (!r.ok) { flash(r.error); return; } flash(`${r.n} deals écrits dans Google Sheets`); if (r.url) window.open(r.url, "_blank", "noopener"); }); };

  // --- glisser-déposer (HTML5) : carte → colonne (étape ou trimestre)
  // l'identifiant glissé est gardé dans une ref : dragover peut arriver avant le rendu qui suit dragstart
  const dragRef = useRef<string | null>(null); const [drag, setDrag] = useState<string | null>(null); const [over, setOver] = useState<string | null>(null);
  const dragProps = (d: DealRow) => ({ draggable: true, onDragStart: (e: React.DragEvent) => { dragRef.current = d.id; setDrag(d.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", d.id); }, onDragEnd: () => { dragRef.current = null; setDrag(null); setOver(null); } });
  const dropProps = (key: string, onDrop: (d: DealRow) => void) => ({
    onDragOver: (e: React.DragEvent) => { if (dragRef.current) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (over !== key) setOver(key); } },
    onDragLeave: (e: React.DragEvent) => { if (over === key && !(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setOver(null); },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); const id = e.dataTransfer.getData("text/plain") || dragRef.current; const d = deals.find((x) => x.id === id); dragRef.current = null; setDrag(null); setOver(null); if (d) onDrop(d); },
  });

  const Seg = <T extends string>({ value, items, onChange, label }: { value: T; items: [T, string][]; onChange: (v: T) => void; label: string }) => (
    <span className="seg sm" role="group" aria-label={label}>{items.map(([k, l]) => <button key={k} type="button" className={value === k ? "on" : ""} aria-pressed={value === k} onClick={() => onChange(k)}>{l}</button>)}</span>
  );
  const Card = ({ d, showYear, stagePill }: { d: DealRow; showYear: boolean; stagePill?: boolean }) => (
    <div className={`dealcard ${drag === d.id ? "dragging" : ""}`} style={{ borderLeftColor: stageInfo(d.stage).color }} role="button" tabIndex={0} onClick={() => setEditing(d)} onKeyDown={(e) => { if (e.key === "Enter") setEditing(d); }} {...dragProps(d)} aria-label={`${d.name} · ${d.accountName || "à rattacher"}`}>
      <div className="acc">{d.accountName ? <span className="truncate">{d.accountName}</span> : <span className="pill pill-warn">à rattacher</span>}</div>
      <div className="nm">{d.name}</div>
      <div className="amts">{d.arr !== null && <span><b>{fmtK(d.arr)}</b> ARR</span>}{d.ps !== null && <span><b>{fmtK(d.ps)}</b> PS</span>}</div>
      <div className="meta">{stagePill && <span className="pill" style={{ background: stageInfo(d.stage).color, color: "#102033" }}>{stageLabel(d.stage)} · {fmtPct(proba(d.stage, probs))}</span>}<span>{d.quarter}{showYear && d.year ? ` ${d.year}` : ""}</span><span className="ml-auto">{d.owner ? ownerName(d.owner) : "sans owner"}</span></div>
    </div>
  );

  // --- vues
  const [showLost, setShowLost] = useState(false);
  const kanban = () => {
    const cols = PIPE_STAGES.filter((s) => prefs.status === "all" || dealStatus(s.id) === prefs.status);
    return (
      <div className="kanban" aria-label="Kanban par étape">
        {cols.map((s) => {
          const rows = F.filter((d) => d.stage === s.id).sort((a, b) => amount(b) - amount(a));
          const a = pipelineAgg(rows, probs); const lost = s.id === STAGE_LOST; const folded = lost && prefs.status !== "lost" && !showLost;
          return (
            <section key={s.id} className={`kcol ${s.id === STAGE_WON ? "won" : ""} ${lost ? "lost" : ""} ${over === s.id ? "over" : ""}`} {...dropProps(s.id, (d) => moveStage(d, s.id))} aria-label={`Étape ${s.label}`}>
              <header><span className="dot" style={{ background: s.color }} /><b>{s.label}</b><span className="muted">{fmtPct(probs[s.id] ?? 0)}</span></header>
              <div className="sub">{a.n} · {fmtK(a.arr) || "0 k€"} ARR · {fmtK(a.ps) || "0 k€"} PS</div>
              {folded ? <button type="button" className="btn-sm mt-2" onClick={() => setShowLost(true)}>Afficher les {rows.length} perdus</button> : rows.map((d) => <Card key={d.id} d={d} showYear={prefs.year === "all"} />)}
              {!folded && !rows.length && <div className="muted mt-3 text-center text-xs">—</div>}
            </section>
          );
        })}
      </div>
    );
  };
  const quarters = () => {
    const src = prefs.status === "lost" ? F : F.filter((d) => d.stage !== STAGE_LOST);
    const keys: { year: number; q: string }[] = prefs.year !== "all" ? QUARTERS.map((q) => ({ year: Number(prefs.year), q })) : [...new Set(src.filter((d) => d.year && d.quarter).map((d) => `${d.year}-${d.quarter}`))].sort().map((k) => ({ year: Number(k.slice(0, 4)), q: k.slice(5) }));
    return (
      <div className="kanban" aria-label="Par trimestre">
        {keys.map(({ year, q }) => {
          const key = `${year}-${q}`;
          const rows = src.filter((d) => d.year === year && d.quarter === q).sort((a, b) => stageIndex(b.stage) - stageIndex(a.stage) || amount(b) - amount(a));
          const a = pipelineAgg(rows, probs); const w = pipelineAgg(rows.filter((d) => d.stage === STAGE_WON), probs);
          return (
            <section key={key} className={`kcol ${over === key ? "over" : ""}`} {...dropProps(key, (d) => moveQuarter(d, q, year))} aria-label={`${q} ${year}`}>
              <header><b>{q} {year}</b><span className="muted">{a.n} deal{a.n > 1 ? "s" : ""}</span></header>
              <div className="sub">pondéré {fmtK(a.arrW) || "0 k€"} ARR · {fmtK(a.psW) || "0 k€"} PS{w.n > 0 && <> · signé {fmtK(w.arr) || "0 k€"} ARR · {fmtK(w.ps) || "0 k€"} PS</>}</div>
              {rows.map((d) => <Card key={d.id} d={d} showYear={false} stagePill />)}
              {!rows.length && <div className="muted mt-3 text-center text-xs">—</div>}
            </section>
          );
        })}
        {!keys.length && <div className="muted p-4 text-sm">Aucun deal daté.</div>}
      </div>
    );
  };
  type SortKey = "name" | "account" | "owner" | "stage" | "sig" | "ps" | "arr";
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: "stage", dir: 1 });
  const table = () => {
    const rows = F.slice().sort((a, b) => {
      const v = (d: DealRow): string | number => sort.k === "name" ? d.name : sort.k === "account" ? d.accountName : sort.k === "owner" ? d.owner : sort.k === "stage" ? stageIndex(d.stage) : sort.k === "sig" ? (d.year ?? 9999) * 10 + qn(d.quarter) : sort.k === "ps" ? d.ps ?? -1 : d.arr ?? -1;
      const x = v(a), y = v(b); return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "fr")) * sort.dir;
    });
    const tot = pipelineAgg(F.filter((d) => d.stage !== STAGE_LOST), probs);
    const Th = ({ k, children, right }: { k?: SortKey; children: React.ReactNode; right?: boolean }) => <th className={right ? "text-right" : ""} aria-sort={k && sort.k === k ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>{k ? <button type="button" className="thbtn" onClick={() => setSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : 1 }))}>{children}{sort.k === k ? (sort.dir === 1 ? " ▲" : " ▼") : ""}</button> : children}</th>;
    return (
      <div className="card overflow-x-auto p-0"><table className="dealtable w-full text-[12.5px]">
        <thead><tr><Th k="name">Deal</Th><Th k="account">Compte</Th><Th k="owner">Owner</Th><Th k="stage">Étape</Th><Th k="sig">Signature</Th><Th k="ps" right>PS</Th><Th k="arr" right>ARR</Th><Th right>Proba</Th><Th right>PS pondéré</Th><Th right>ARR pondéré</Th><Th>Commentaire</Th></tr></thead>
        <tbody>{rows.map((d) => { const p = proba(d.stage, probs); return (
          <tr key={d.id} className="cursor-pointer hover:bg-zinc-50" onClick={() => setEditing(d)}>
            <td className="font-medium text-[var(--navy)]">{d.name}</td>
            <td>{d.accountId ? <Link className="underline" href={`/comptes/${d.accountId}`} onClick={(e) => e.stopPropagation()}>{d.accountName}</Link> : <span className="pill pill-warn">à rattacher</span>}</td>
            <td>{d.owner ? ownerName(d.owner) : <span className="muted">—</span>}</td>
            <td><span className="pill" style={{ background: stageInfo(d.stage).color, color: "#102033" }}>{stageLabel(d.stage)}</span></td>
            <td className="whitespace-nowrap">{d.quarter} {d.year ?? ""}</td>
            <td className="text-right">{fmtK(d.ps)}</td><td className="text-right">{fmtK(d.arr)}</td><td className="text-right">{fmtPct(p)}</td>
            <td className="text-right">{fmtK((d.ps ?? 0) * p)}</td><td className="text-right">{fmtK((d.arr ?? 0) * p)}</td>
            <td className="muted max-w-[260px] truncate" title={d.notes}>{d.notes}</td>
          </tr>); })}
        </tbody>
        <tfoot><tr className="font-semibold"><td colSpan={5}>Total (hors perdus)</td><td className="text-right">{fmtK(tot.ps) || "0 k€"}</td><td className="text-right">{fmtK(tot.arr) || "0 k€"}</td><td /><td className="text-right">{fmtK(tot.psW) || "0 k€"}</td><td className="text-right">{fmtK(tot.arrW) || "0 k€"}</td><td /></tr></tfoot>
      </table>{!rows.length && <div className="muted p-4 text-sm">Aucun deal pour ces filtres.</div>}</div>
    );
  };

  const kpiObj = (val: number, raw: number, obj: number | null | undefined) => {
    if (!objective || obj === null || obj === undefined || !obj) return null;
    const att = val / obj;
    return <><div className="det"><span className={att >= 1 ? "text-[var(--green)]" : "text-[var(--amber)]"} style={{ fontWeight: 600 }}>{Math.round(att * 100)} %</span> de l’objectif {fmtK(obj)} · brut {fmtK(raw) || "0 k€"} · couverture {(raw / obj).toFixed(2).replace(".", ",")} · écart {val - obj >= 0 ? "+" : "−"}{fmtK(Math.abs(val - obj)) || "0 k€"}</div><div className="bar"><span style={{ width: `${Math.min(100, Math.round(att * 100))}%` }} /></div></>;
  };
  const stageCount = (id: string) => open.filter((d) => d.stage === id).length;
  const detail = [["5. Closing", "Closing"], ["4. Legal", "Legal"], ["3. Nego", "Nego"]].filter(([id]) => stageCount(id) > 0).map(([id, l]) => `${stageCount(id)} ${l}`).join(" · ");

  return (
    <div className="pipeline">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Seg<string> label="Année" value={prefs.year} items={[["all", "Toutes"], ...years.map((y) => [y, y] as [string, string])]} onChange={(year) => setPrefs({ year })} />
        <Seg<string> label="Owner" value={prefs.owner} items={[["all", "Tous"], ...users.map((u) => [u.code, u.name || ownerName(u.code)] as [string, string])]} onChange={(owner) => setPrefs({ owner })} />
        <Seg<PipePrefs["type"]> label="Type de revenu" value={prefs.type} items={[["all", "Licences + PS"], ["lic", "Licences"], ["ps", "PS"]]} onChange={(type) => setPrefs({ type })} />
        <Seg<PipePrefs["status"]> label="Statut" value={prefs.status} items={[["all", "Tous statuts"], ["open", "En cours"], ["won", "Closed"], ["lost", "Perdus"]]} onChange={(status) => setPrefs({ status })} />
        <Seg<PipeView> label="Vue" value={prefs.view} items={[["kanban", "Kanban"], ["quarter", "Par trimestre"], ["table", "Tableau"]]} onChange={(view) => setPrefs({ view })} />
        <span className="flex-1" />
        <button type="button" className="btn-sm" disabled={busy === "sheets"} onClick={exportSheets} title="Écrit tous les deals dans la feuille Google configurée (Admin › Pipeline)">{busy === "sheets" ? "Export…" : "↗ Google Sheets"}</button>
        <button type="button" className="btn-primary" onClick={() => setEditing("new")}>+ Deal</button>
      </div>
      <div className="kpis">
        <div className="kpi accent"><div className="lab">ARR {prefs.year !== "all" ? prefs.year : ""} · pondéré</div><div className="val">{fmtK(agg.arrW) || "0 k€"}</div>{kpiObj(agg.arrW, agg.arr, objective?.arr) ?? <div className="det">brut {fmtK(agg.arr) || "0 k€"}{prefs.year === "all" ? " · objectif : choisis une année" : ""}</div>}</div>
        <div className="kpi"><div className="lab">PS {prefs.year !== "all" ? prefs.year : ""} · pondéré</div><div className="val">{fmtK(agg.psW) || "0 k€"}</div>{kpiObj(agg.psW, agg.ps, objective?.ps) ?? <div className="det">brut {fmtK(agg.ps) || "0 k€"}</div>}</div>
        <div className="kpi"><div className="lab">Signé (Closed)</div><div className="val">{fmtK(won.arr) || "0 k€"} <span className="text-[13px] font-normal opacity-70">ARR</span></div><div className="det">{fmtK(won.ps) || "0 k€"} PS · {won.n} deal{won.n > 1 ? "s" : ""}</div></div>
        <div className="kpi"><div className="lab">Deals ouverts</div><div className="val">{open.length}</div><div className="det">{detail || "—"}</div></div>
      </div>
      <div className="qband">{QUARTERS.map((q, i) => <div key={q} className="qcell"><b>{q}</b><span>{fmtK(byQ[i].arrW) || "0 k€"} ARR</span><span>{fmtK(byQ[i].psW) || "0 k€"} PS</span><span className="muted">{byQ[i].n} deal{byQ[i].n > 1 ? "s" : ""}</span></div>)}</div>
      {prefs.view === "kanban" ? kanban() : prefs.view === "quarter" ? quarters() : table()}
      {editing && <DealEditor me={me} deal={editing === "new" ? null : editing} users={users} settings={settings} years={years} onClose={() => setEditing(null)} onSaved={(msg) => { setEditing(null); flash(msg); router.refresh(); }} onDelete={remove} />}
      {toast && <div className="toast" role="status">{toast.text}{toast.undo && <button type="button" className="ml-3 underline" onClick={toast.undo}>Annuler</button>}</div>}
    </div>
  );
}
