"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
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
export default function CallList({ owner, late, nodate, later, canReorder }: { owner: string; late: CallRow[]; nodate: CallRow[]; later: CallRow[]; canReorder: boolean }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [order, setOrder] = useState(nodate);
  useEffect(() => setOrder(nodate), [nodate]);
  const drag = useRef<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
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
  const Row = ({ r, dnd }: { r: CallRow; dnd: boolean }) => {
    const cls = r.due === "late" ? "late" : r.due === "today" ? "today" : r.due === "later" ? "later" : "";
    const txt = r.due === "late" ? `En retard · ${fmtDate(r.callbackDate)}` : r.due === "today" ? "Aujourd'hui" : r.due === "later" ? fmtDate(r.callbackDate) : "Choisir une date";
    return (
      <tr className={`r ${dragging === r.id ? "drag" : ""} ${over === r.id ? "over" : ""}`} draggable={dnd} data-id={r.id}
        onDragStart={(e) => { if (!dnd) return; drag.current = r.id; setDragging(r.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", r.id); }}
        onDragOver={(e) => { if (dnd && drag.current) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (over !== r.id) setOver(r.id); } }}
        onDragLeave={() => { if (over === r.id) setOver(null); }}
        onDrop={(e) => { if (dnd) { e.preventDefault(); drop(r.id); } }}
        onDragEnd={() => { drag.current = null; setDragging(null); setOver(null); }}>
        <td className="c-hdl w-6 pr-0">{dnd ? <span className="hdl" title="Glisser pour réordonner" aria-label="Réordonner">⠿</span> : null}</td>
        <td className="c-name min-w-0"><Link className="font-medium text-[var(--navy)] hover:underline" href={`/comptes/${r.a}?c=${encodeURIComponent(r.id)}`}>{r.fn} {r.ln}</Link><div className="muted truncate text-[12px] md:max-w-[380px]">{r.an}{r.ti && ` · ${r.ti}`}</div></td>
        <td className="c-tel whitespace-nowrap">
          <span className={`star mr-1 ${r.kp ? "on" : ""}`} title={r.kp ? "Key people" : ""} aria-hidden="true">{r.kp ? "★" : "☆"}</span>
          {r.te ? <a className="telpill" href={`tel:${telHref(r.te)}`} title="Appeler">☎ {r.te}</a> : <><span className="telpill none">pas de numéro</span><button type="button" className="telpill none ml-1 px-2" title="Renseigner un numéro" onClick={() => openContact(r.id)}>+</button></>}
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
  };
  const Grp = ({ t, arr, dnd }: { t: string; arr: CallRow[]; dnd?: boolean }) => arr.length ? <>
    <tr className="grp"><td colSpan={6}>{t} · {arr.length}</td></tr>
    {arr.map((r) => <Row key={r.id} r={r} dnd={!!dnd} />)}
  </> : null;
  return (
    <div className="overflow-x-auto">
      <table className="cctable">
        <thead><tr><th /><th>Contact</th><th>Téléphone</th><th>Rappel</th><th>Dernier échange</th><th /></tr></thead>
        <tbody><Grp t="En retard ou aujourd'hui" arr={late} /><Grp t="À appeler" arr={order} dnd={canReorder} /><Grp t="Planifiés plus tard" arr={later} /></tbody>
      </table>
    </div>
  );
}
