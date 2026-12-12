"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { undoImport } from "@/app/actions/integrations";
import { ownerName } from "@/lib/format";

export type ImportRunRow = { id: string; file: string; by: string; at: string; nC: number; nM: number; nA: number; ev: string; undone: string };
const dt = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Imports récents (impHistoryCard) : compteurs et « Annuler cet import ». */
export default function ImportHistory({ runs }: { runs: ImportRunRow[] }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [msg, setMsg] = useState("");
  if (!runs.length) return null;
  const undo = (r: ImportRunRow) => {
    if (!confirm(`Annuler l'import de « ${r.file} » du ${dt(r.at)} ?\n\n• ${r.nC} contact(s) créé(s) par cet import seront supprimés, y compris les modifications faites depuis\n• ${r.nA} compte(s) créé(s) seront supprimés s'ils n'ont pas d'autre contact\n• ${r.nM} contact(s) complété(s) retrouvent leurs valeurs d'avant (champs non retouchés depuis)`)) return;
    start(async () => { const res = await undoImport(r.id); setMsg(res.ok ? `Import annulé : ${res.contacts} contact(s) supprimé(s)${res.restored ? `, ${res.restored} restauré(s)` : ""}` : res.error); router.refresh(); });
  };
  return (
    <section className="card">
      <h3 className="flex items-center gap-2 text-[15px] font-semibold text-[var(--navy)]">Imports récents <span className="muted text-xs font-normal">{runs.length}</span></h3>
      {msg && <div className="mt-2 rounded border border-[var(--line)] bg-zinc-50 px-3 py-2 text-sm">{msg}</div>}
      <div className="mt-2 overflow-x-auto"><table className="w-full text-[12.5px]"><thead><tr><th>Date</th><th>Fichier</th><th>Par</th><th className="text-right">Créés</th><th className="text-right">Complétés</th><th className="text-right">Comptes</th><th>Événement</th><th></th></tr></thead>
        <tbody>{runs.map((r) => <tr key={r.id} className={r.undone ? "opacity-50" : ""}><td className="whitespace-nowrap">{dt(r.at)}</td><td className="max-w-[240px] truncate" title={r.file}>{r.file}</td><td>{ownerName(r.by)}</td><td className="text-right">{r.nC}</td><td className="text-right">{r.nM}</td><td className="text-right">{r.nA}</td><td>{r.ev}</td>
          <td className="text-right">{r.undone ? <span className="pill s-grey">annulé le {new Date(r.undone).toLocaleDateString("fr-FR")}</span> : <button type="button" className="btn-sm btn-danger" disabled={pending} onClick={() => undo(r)}>Annuler cet import</button>}</td></tr>)}</tbody></table></div>
    </section>
  );
}
