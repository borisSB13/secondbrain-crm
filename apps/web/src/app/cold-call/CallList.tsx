"use client";
import Link from "next/link";
import { useTransition, useState } from "react";
import { useRouter } from "next/navigation";
import type { CallRow } from "@/lib/queries/coldcall";
import { setCallback, removeFromCallList } from "@/app/actions/coldcall";
import { fmtDate } from "@/lib/format";
import { Star } from "@/components/Badge";

/** Tableau de la liste d'appels, par groupe d'urgence (viewCalls de crm.html). */
export default function CallList({ owner, late, nodate, later }: { owner: string; late: CallRow[]; nodate: CallRow[]; later: CallRow[] }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [copied, setCopied] = useState("");
  const copy = (v: string) => { navigator.clipboard?.writeText(v).then(() => { setCopied(v); setTimeout(() => setCopied(""), 1200); }); };
  const Row = ({ r }: { r: CallRow }) => {
    const cls = r.due === "late" ? "border-red-300 bg-red-50 text-red-700" : r.due === "today" ? "border-amber-300 bg-amber-50 text-amber-800" : r.due === "later" ? "border-blue-200 bg-blue-50 text-[var(--navy)]" : "border-zinc-300 text-zinc-500";
    const txt = r.due === "late" ? `En retard · ${fmtDate(r.callbackDate)}` : r.due === "today" ? "Aujourd'hui" : r.due === "later" ? fmtDate(r.callbackDate) : "Choisir une date";
    return (
      <tr className="border-t border-zinc-100 text-sm hover:bg-zinc-50">
        <td className="px-3 py-2"><Link className="font-medium hover:underline" href={`/contacts/${r.id}`}>{r.fn} {r.ln}</Link><div className="muted text-xs">{r.an}{r.ti && ` · ${r.ti.slice(0, 48)}`}</div></td>
        <td className="px-3 py-2 whitespace-nowrap"><Star on={r.kp} /> {r.te ? <button type="button" className="btn-sm" onClick={() => copy(r.te)} title="Copier le numéro">☎ {copied === r.te ? "copié" : r.te}</button> : <span className="rounded bg-red-50 px-1.5 text-xs text-red-700">pas de numéro</span>}{r.badTe && <span className="ml-1 rounded bg-red-50 px-1.5 text-xs text-red-700">faux</span>}</td>
        <td className="px-3 py-2 whitespace-nowrap">
          <label className={`relative inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${cls}`} title="Modifier la date de rappel">📅 {txt}
            <input type="date" className="absolute inset-0 cursor-pointer opacity-0" value={r.callbackDate ?? ""} onChange={(e) => start(async () => { await setCallback(r.id, owner, e.target.value); router.refresh(); })} aria-label="Date de rappel" />
          </label>
          {r.callbackDate && <button type="button" className="ml-1 text-zinc-400 hover:text-zinc-700" title="Retirer la date" onClick={() => start(async () => { await setCallback(r.id, owner, ""); router.refresh(); })}>×</button>}
        </td>
        <td className="muted max-w-[300px] truncate px-3 py-2" title={r.lastLine}>{r.lastLine}</td>
        <td className="px-3 py-2 text-right whitespace-nowrap"><button type="button" className="btn-sm" onClick={() => start(async () => { await removeFromCallList(r.id, owner); router.refresh(); })}>Retirer</button></td>
      </tr>
    );
  };
  const Grp = ({ t, arr }: { t: string; arr: CallRow[] }) => arr.length ? <>
    <tr className="bg-zinc-50 text-xs font-semibold uppercase tracking-wide text-zinc-500"><td colSpan={5} className="px-3 py-1.5">{t} · {arr.length}</td></tr>
    {arr.map((r) => <Row key={r.id} r={r} />)}
  </> : null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <thead><tr className="text-xs text-zinc-500"><th className="px-3 py-2 font-medium">Contact</th><th className="px-3 py-2 font-medium">Téléphone</th><th className="px-3 py-2 font-medium">Rappel</th><th className="px-3 py-2 font-medium">Dernier échange</th><th /></tr></thead>
        <tbody><Grp t="En retard ou aujourd'hui" arr={late} /><Grp t="À appeler" arr={nodate} /><Grp t="Planifiés plus tard" arr={later} /></tbody>
      </table>
    </div>
  );
}
