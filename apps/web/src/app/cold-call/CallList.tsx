"use client";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { CallRow } from "@/lib/queries/coldcall";
import { setCallback, removeFromCallList, reorderCallList } from "@/app/actions/coldcall";
import { fmtDate } from "@/lib/format";
import { telHref } from "@sbcrm/core";
import { openContact } from "@/components/openContact";
import DatePill from "@/components/DatePill";

/**
 * Liste d'appels : rappels en retard / du jour, à appeler (key people d'abord, puis ordre manuel par
 * glisser-déposer), planifiés plus tard. Le numéro est un lien tel: (appel direct sur mobile).
 */
type RowCtx = { owner: string; dragging: string | null; over: string | null; setOver: (id: string | null) => void; isDragging: () => boolean; beginDrag: (id: string) => void; endDrag: () => void; drop: (id: string) => void; touchDrag: (e: React.PointerEvent<HTMLElement>, id: string) => void; act: (fn: () => Promise<void>) => void; refresh: () => void };

/** Ligne de la liste (hors du composant parent : un composant recréé à chaque rendu serait démonté, ce qui casse le glisser au doigt). */
function Row({ r, dnd, c }: { r: CallRow; dnd: boolean; c: RowCtx }) {
  const { owner, dragging, over, setOver, isDragging, beginDrag, endDrag, drop, touchDrag, act: start, refresh } = c;
  const router = { refresh };
  const cls = r.due === "late" ? "late" : r.due === "today" ? "today" : r.due === "later" ? "later" : "";
  const txt = r.due === "late" ? `En retard · ${fmtDate(r.callbackDate)}` : r.due === "today" ? "Aujourd'hui" : r.due === "later" ? fmtDate(r.callbackDate) : "Choisir une date";
  return (
      <tr className={`r ${dragging === r.id ? "drag" : ""} ${over === r.id ? "over" : ""}`} draggable={dnd} data-id={r.id}
        onDragStart={(e) => { if (!dnd) return; beginDrag(r.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", r.id); }}
        onDragOver={(e) => { if (dnd && isDragging()) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (over !== r.id) setOver(r.id); } }}
        onDragLeave={() => { if (over === r.id) setOver(null); }}
        onDrop={(e) => { if (dnd) { e.preventDefault(); drop(r.id); } }}
        onDragEnd={endDrag}>
        <td className="c-hdl w-6 pr-0">{dnd ? <span className="hdl" title="Glisser pour réordonner" aria-label="Réordonner" onPointerDown={(e) => touchDrag(e, r.id)}>⠿</span> : null}</td>
        <td className="c-name min-w-0"><Link className="font-medium text-[var(--navy)] hover:underline" href={`/comptes/${r.a}?c=${encodeURIComponent(r.id)}`}>{r.fn} {r.ln}</Link><div className="muted truncate text-[12px] md:max-w-[380px]">{r.an}{r.ti && ` · ${r.ti}`}</div></td>
        <td className="c-tel whitespace-nowrap">
          <span className={`star mr-1 ${r.kp ? "on" : ""}`} title={r.kp ? "Key people" : ""} aria-hidden="true">{r.kp ? "★" : "☆"}</span>
          {r.te ? <a className="telpill" href={`tel:${telHref(r.te)}`} title={`Appeler ${r.te}`} aria-label={`Appeler ${r.fn} ${r.ln}`}><span className="ico" aria-hidden="true">☎</span><span className="num">{r.te}</span></a> : <><span className="telpill none"><span className="num">pas de numéro</span><span className="ico" aria-hidden="true">☎</span></span><button type="button" className="telpill none plus ml-1 px-2" title="Renseigner un numéro" aria-label="Renseigner un numéro" onClick={() => openContact(r.id)}>+</button></>}
          {r.badTe && <span className="pill pill-red ml-1">faux</span>}
        </td>
        <td className="c-date whitespace-nowrap">
          <DatePill value={r.callbackDate ?? ""} cls={cls} text={txt} title={r.callbackDate ? "Modifier la date de rappel" : "Choisir une date de rappel : calendrier ou saisie au clavier"} label="Date de rappel" onChange={(v) => start(async () => { await setCallback(r.id, owner, v); router.refresh(); })} />
          {r.callbackDate && <button type="button" className="ml-1 text-[var(--muted)] hover:text-[var(--navy)]" title="Retirer la date" onClick={() => start(async () => { await setCallback(r.id, owner, ""); router.refresh(); })}>×</button>}
        </td>
        <td className="c-last muted truncate md:max-w-[360px]" title={r.lastLine}>{r.lastLine}</td>
        <td className="c-rm whitespace-nowrap text-right"><button type="button" className="text-[13px] font-semibold text-[var(--navy)] hover:underline" onClick={() => start(async () => { await removeFromCallList(r.id, owner); router.refresh(); })}>Retirer</button></td>
      </tr>
  );
}

export default function CallList({ owner, late, nodate, later, canReorder }: { owner: string; late: CallRow[]; nodate: CallRow[]; later: CallRow[]; canReorder: boolean }) {
  const router = useRouter();
  const [, start] = useTransition();
  // ordre local (optimiste) réinitialisé quand la liste serveur change (motif « état dérivé », sans effet)
  const [local, setLocal] = useState<{ from: CallRow[]; order: CallRow[] }>({ from: nodate, order: nodate });
  const order = local.from === nodate ? local.order : nodate;
  const setOrder = (o: CallRow[]) => setLocal({ from: nodate, order: o });
  const drag = useRef<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const overRef = useRef<string | null>(null);
  const setOverBoth = (id: string | null) => { overRef.current = id; setOver(id); };
  /** Mobile : glisser au doigt depuis la poignée (pointer events + capture ; la souris garde le drag & drop HTML5). */
  const touchDrag = (e: React.PointerEvent<HTMLElement>, id: string) => {
    if (e.pointerType === "mouse") return;
    e.preventDefault();
    const h = e.currentTarget; drag.current = id; setDragging(id); setOverBoth(null);
    h.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const tr = document.elementsFromPoint(ev.clientX, ev.clientY).map((x) => (x as HTMLElement).closest?.("tr.r[data-id]") as HTMLElement | null).find(Boolean);
      const tid = tr?.dataset.id ?? null;
      if (tid !== overRef.current) setOverBoth(tid && tid !== id && order.some((r) => r.id === tid) ? tid : null);
      if (ev.clientY < 90) window.scrollBy(0, -10); else if (ev.clientY > window.innerHeight - 70) window.scrollBy(0, 10);
    };
    const end = () => {
      document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", end); document.removeEventListener("pointercancel", end);
      const tid = overRef.current; overRef.current = null;
      if (tid) drop(tid); else { drag.current = null; setDragging(null); setOver(null); }
    };
    document.addEventListener("pointermove", move); document.addEventListener("pointerup", end); document.addEventListener("pointercancel", end);
  };
  const drop = (targetId: string) => {
    const src = drag.current; drag.current = null; setOver(null); setDragging(null);
    if (!src || src === targetId) return;
    const arr = [...order]; const from = arr.findIndex((r) => r.id === src); const to = arr.findIndex((r) => r.id === targetId);
    if (from < 0 || to < 0) return;
    const [m] = arr.splice(from, 1); arr.splice(to, 0, m);
    // les key people restent en tête : tri stable par étoile, puis ordre déposé
    const sorted = [...arr].sort((x, y) => Number(y.kp) - Number(x.kp));
    setOrder(sorted);
    start(async () => { await reorderCallList(owner, sorted.map((r) => r.id)); router.refresh(); });
  };
  const ctx: RowCtx = { owner, dragging, over, setOver, isDragging: () => !!drag.current, beginDrag: (id) => { drag.current = id; setDragging(id); }, endDrag: () => { drag.current = null; setDragging(null); setOver(null); }, drop, touchDrag, act: (fn) => start(fn), refresh: () => router.refresh() };
  const grp = (t: string, arr: CallRow[], dnd?: boolean) => arr.length ? <>
    <tr className="grp"><td colSpan={6}>{t} · {arr.length}</td></tr>
    {arr.map((r) => <Row key={r.id} r={r} dnd={!!dnd} c={ctx} />)}
  </> : null;
  return (
    <div className="overflow-x-auto">
      <table className="cctable">
        <thead><tr><th /><th>Contact</th><th>Téléphone</th><th>Rappel</th><th>Dernier échange</th><th /></tr></thead>
        <tbody>{grp("En retard ou aujourd'hui", late)}{grp("À appeler", order, canReorder)}{grp("Planifiés plus tard", later)}</tbody>
      </table>
    </div>
  );
}
