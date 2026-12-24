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
type RowCtx = { owner: string; dragging: string | null; over: string | null; setOver: (id: string | null) => void; isDragging: () => boolean; beginDrag: (id: string) => void; endDrag: () => void; drop: (id: string) => void; touchDrag: (e: React.PointerEvent<HTMLElement>, id: string) => void; pressDrag: (e: React.PointerEvent<HTMLElement>, id: string) => void; act: (fn: () => Promise<void>) => void; refresh: () => void };

/** Origine Outreach (campaign, étape, script) affichée sous le nom : le script se déplie au clic. */
function OriginLine({ o }: { o: NonNullable<CallRow["origin"]> }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-0.5 text-[12px] text-[var(--green-dark)]">
      <Link className="hover:underline" href={`/outreach/campaigns/${o.campaignId}`}>{o.campaignName}</Link> · étape {o.step} · Cold call{o.script && <> · <button type="button" className="underline" onClick={() => setOpen(!open)}>{open ? "masquer le script" : "script"}</button></>}
      {open && o.script && <div className="mt-1 whitespace-pre-wrap rounded-lg border border-[var(--line)] bg-[#f8fafc] px-2.5 py-1.5 text-[12.5px] text-[var(--ink)]">{o.script}</div>}
    </div>
  );
}

/** Ligne de la liste (hors du composant parent : un composant recréé à chaque rendu serait démonté, ce qui casse le glisser au doigt). */
function Row({ r, dnd, c }: { r: CallRow; dnd: boolean; c: RowCtx }) {
  const { owner, dragging, over, setOver, isDragging, beginDrag, endDrag, drop, touchDrag, pressDrag, act: start, refresh } = c;
  const router = { refresh };
  const cls = r.due === "late" ? "late" : r.due === "today" ? "today" : r.due === "later" ? "later" : "";
  const txt = r.due === "late" ? `En retard · ${fmtDate(r.callbackDate)}` : r.due === "today" ? "Aujourd'hui" : r.due === "later" ? fmtDate(r.callbackDate) : "Choisir une date";
  const o = r.origin;
  return (
      <tr className={`r ${dragging === r.id ? "drag" : ""} ${over === r.id ? "over" : ""}`} draggable={dnd} data-id={r.id}
        onDragStart={(e) => { if (!dnd) return; beginDrag(r.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", r.id); }}
        onDragOver={(e) => { if (dnd && isDragging()) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (over !== r.id) setOver(r.id); } }}
        onDragLeave={() => { if (over === r.id) setOver(null); }}
        onDrop={(e) => { if (dnd) { e.preventDefault(); drop(r.id); } }}
        onDragEnd={endDrag}
        onPointerDown={(e) => { if (dnd) pressDrag(e, r.id); }}
        onContextMenu={(e) => { if (dnd && isDragging()) e.preventDefault(); }}>
        <td className="c-hdl w-6 pr-0">{dnd ? <span className="hdl" title="Glisser pour réordonner" aria-label="Réordonner" onPointerDown={(e) => touchDrag(e, r.id)}>⠿</span> : null}</td>
        <td className="c-name min-w-0"><Link className="font-medium text-[var(--navy)] hover:underline" href={`/contacts/${r.id}`}>{r.fn} {r.ln}</Link>{o && <span className="pill pill-ok ml-1.5 align-middle" title={`Campaign « ${o.campaignName} » · étape ${o.step}`}>Outreach</span>}<div className="muted truncate text-[12px] md:max-w-[380px]">{r.an}{r.ti && ` · ${r.ti}`}</div>{o && <OriginLine o={o} />}</td>
        <td className="c-tel whitespace-nowrap">
          <span className={`star mr-1 ${r.kp ? "on" : ""}`} title={r.kp ? "Key people" : ""} aria-hidden="true">{r.kp ? "★" : "☆"}</span>
          {r.te ? <a className="telpill" href={`tel:${telHref(r.te)}`} title={`Appeler ${r.te}`} aria-label={`Appeler ${r.fn} ${r.ln}`}><span className="ico" aria-hidden="true">☎</span><span className="num">{r.te}</span></a> : <><span className="telpill none"><span className="num">pas de numéro</span><span className="ico" aria-hidden="true">☎</span></span><button type="button" className="telpill none plus ml-1 px-2" title="Renseigner un numéro" aria-label="Renseigner un numéro" onClick={() => openContact(r.id)}>+</button></>}
          {r.badTe && <span className="pill pill-red ml-1">faux</span>}
        </td>
        <td className="c-date whitespace-nowrap">
          <DatePill value={r.callbackDate ?? ""} cls={cls} text={txt} title={r.callbackDate ? "Modifier la date de rappel" : "Choisir une date de rappel : calendrier ou saisie au clavier"} label="Date de rappel" onChange={(v) => start(async () => { await setCallback(r.id, owner, v); router.refresh(); })} />
          {r.callbackDate && <button type="button" className="ml-1 text-[var(--muted)] hover:text-[var(--navy)]" title="Retirer la date" onClick={() => start(async () => { await setCallback(r.id, owner, ""); router.refresh(); })}>×</button>}
        </td>
        <td className="c-last muted truncate md:max-w-[360px]" title={r.lastLine}>{o && !r.callbackDate && <span className="pill pill-warn mr-1.5">{o.windowEnd ? `Fenêtre jusqu'au ${fmtDate(o.windowEnd)}` : "Fenêtre"} · essai {o.attempts}/{o.maxAttempts}</span>}{r.lastLine}</td>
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
  const pressTimer = useRef<number | null>(null);
  /** Réordonne `cur` : `src` passe avant ou après `target` (key people toujours en tête) ; null si rien ne change. */
  const moved = (cur: CallRow[], src: string, target: string, after: boolean): CallRow[] | null => {
    const from = cur.findIndex((r) => r.id === src); if (from < 0) return null;
    const rest = cur.filter((r) => r.id !== src); const ti = rest.findIndex((r) => r.id === target); if (ti < 0) return null;
    const to = after ? ti + 1 : ti; if (to === from) return null;
    rest.splice(to, 0, cur[from]);
    const sorted = rest.slice().sort((x, y) => Number(y.kp) - Number(x.kp));
    return sorted.every((r, k) => r.id === cur[k].id) ? null : sorted;
  };
  /**
   * Mobile : glisser au doigt. La liste se réordonne en direct sous le doigt (la carte soulevée suit la position),
   * la page ne défile plus pendant le geste (sauf près des bords : défilement automatique), vibration au départ.
   */
  const startTouch = (el: HTMLElement, pointerId: number, id: string, x0: number, y0: number) => {
    const before = order; let cur = order; // ordre courant pendant le geste (la fermeture reste à jour sans ref)
    drag.current = id; setDragging(id); setOverBoth(null);
    try { el.setPointerCapture(pointerId); } catch { /* élément déjà démonté */ }
    try { navigator.vibrate?.(12); } catch { /* non supporté */ }
    const block = (ev: TouchEvent) => ev.preventDefault();
    document.addEventListener("touchmove", block, { passive: false });
    let x = x0, y = y0, raf = 0, active = true;
    const hit = () => {
      const tr = document.elementsFromPoint(x, y).map((n) => (n as HTMLElement).closest?.("tr.r[data-id]") as HTMLElement | null).find(Boolean);
      const tid = tr?.dataset.id; 
      if (tr && tid && tid !== id) { const b = tr.getBoundingClientRect(); const next = moved(cur, id, tid, y > b.top + b.height / 2); if (next) { cur = next; setOrder(next); } }
    };
    const tick = () => {
      if (!active) return;
      const edge = 90, h = window.innerHeight;
      if (y < edge) window.scrollBy(0, -Math.ceil((edge - y) / 5)); else if (y > h - edge) window.scrollBy(0, Math.ceil((y - (h - edge)) / 5));
      if (y < edge || y > h - edge) hit();
      raf = requestAnimationFrame(tick);
    };
    const move = (ev: PointerEvent) => { x = ev.clientX; y = ev.clientY; hit(); };
    const end = () => {
      active = false; cancelAnimationFrame(raf);
      document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", end); document.removeEventListener("pointercancel", end); document.removeEventListener("touchmove", block);
      drag.current = null; setDragging(null); setOver(null);
      if (cur !== before && !cur.every((r, k) => r.id === before[k]?.id)) { const ids = cur.map((r) => r.id); start(async () => { await reorderCallList(owner, ids); router.refresh(); }); }
    };
    document.addEventListener("pointermove", move); document.addEventListener("pointerup", end); document.addEventListener("pointercancel", end);
    raf = requestAnimationFrame(tick);
  };
  /** Poignée ⠿ : glisser immédiat (la souris garde le drag & drop HTML5). */
  const touchDrag = (e: React.PointerEvent<HTMLElement>, id: string) => {
    if (e.pointerType === "mouse") return;
    e.preventDefault(); e.stopPropagation();
    startTouch(e.currentTarget, e.pointerId, id, e.clientX, e.clientY);
  };
  /** Carte entière : appui long (350 ms sans bouger) puis glisser ; un défilement ou un tap annule. */
  const pressDrag = (e: React.PointerEvent<HTMLElement>, id: string) => {
    if (e.pointerType === "mouse" || drag.current) return;
    const t = e.target as HTMLElement; if (t.closest("a, button, input, select, textarea, .hdl")) return;
    const el = e.currentTarget, pid = e.pointerId, x0 = e.clientX, y0 = e.clientY;
    const cancel = () => { if (pressTimer.current) { clearTimeout(pressTimer.current); pressTimer.current = null; } document.removeEventListener("pointermove", onMove); document.removeEventListener("pointerup", cancel); document.removeEventListener("pointercancel", cancel); };
    const onMove = (ev: PointerEvent) => { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) cancel(); };
    document.addEventListener("pointermove", onMove); document.addEventListener("pointerup", cancel); document.addEventListener("pointercancel", cancel);
    pressTimer.current = window.setTimeout(() => { cancel(); startTouch(el, pid, id, x0, y0); }, 350);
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
  const ctx: RowCtx = { owner, dragging, over, setOver, isDragging: () => !!drag.current, beginDrag: (id) => { drag.current = id; setDragging(id); }, endDrag: () => { drag.current = null; setDragging(null); setOver(null); }, drop, touchDrag, pressDrag, act: (fn) => start(fn), refresh: () => router.refresh() };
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
