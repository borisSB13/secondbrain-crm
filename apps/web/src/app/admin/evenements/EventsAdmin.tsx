"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { renameEvent, setEventColor, addEvent, deleteEvent } from "@/app/actions/admin";
import { setEventDates } from "@/app/actions/events";
import { PAL_LAB } from "../listes/[kind]/ValueListAdmin";

type Ev = { id: string; label: string; color: string; dateFrom: string; dateTo: string; used: number };

/** Gestion des événements (viewAdmin0 k='ev') : nom, couleur, début / fin, contacts, suppression, ajout. */
export default function EventsAdmin({ items }: { items: Ev[] }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [msg, setMsg] = useState("");
  const [newLab, setNewLab] = useState(""); const [newCol, setNewCol] = useState("s-green"); const [newFrom, setNewFrom] = useState(""); const [newTo, setNewTo] = useState("");
  const [del, setDel] = useState<Ev | null>(null); const [repl, setRepl] = useState("");
  const run = (fn: () => Promise<{ ok: boolean; error?: string } & Record<string, unknown>>, okMsg?: (r: Record<string, unknown>) => string) => start(async () => { const r = await fn(); setMsg(r.ok ? (okMsg ? okMsg(r) : "") : (r.error ?? "Erreur")); router.refresh(); });
  const colSel = (val: string, onChange: (c: string) => void, label: string) => <select className={`ps w-auto min-w-[120px] ${val || "s-grey"}`} value={val} onChange={(e) => onChange(e.target.value)} aria-label={label}>{PAL_LAB.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</select>;
  const add = () => run(() => addEvent(newLab, newCol, newFrom, newTo), () => { setNewLab(""); setNewFrom(""); setNewTo(""); return `« ${newLab.trim()} » ajouté`; });
  return (
    <section className="card">
      <h1 className="text-xl font-semibold text-[var(--navy)]">Événements</h1>
      {msg && <div className="mt-2 rounded-lg border border-[var(--line)] bg-zinc-50 px-3 py-1.5 text-sm">{msg}</div>}
      <div className="mt-3 overflow-x-auto"><table className="w-full text-[12.5px]"><thead><tr><th>Nom</th><th>Couleur</th><th>Début</th><th>Fin</th><th className="text-right">Contacts</th><th></th></tr></thead>
        <tbody>{items.map((e) => <tr key={e.id}>
          <td><input className="ci w-72 font-medium" defaultValue={e.label} onBlur={(ev) => { const l = ev.target.value.trim(); if (l && l !== e.label) run(() => renameEvent(e.id, l), () => `Renommé en « ${l} »`); }} onKeyDown={(ev) => { if (ev.key === "Enter") (ev.target as HTMLInputElement).blur(); }} aria-label={`Nom de ${e.id}`} />{e.label !== e.id && <div className="muted pl-2 text-[11px]">nom d'origine : {e.id}</div>}</td>
          <td>{colSel(e.color, (c) => run(() => setEventColor(e.id, c)), `Couleur de ${e.label}`)}</td>
          <td><input type="date" className="ci" defaultValue={e.dateFrom} onChange={(ev) => run(() => setEventDates(e.id, ev.target.value, e.dateTo))} aria-label={`Début de ${e.label}`} /></td>
          <td><input type="date" className="ci" defaultValue={e.dateTo} onChange={(ev) => run(() => setEventDates(e.id, e.dateFrom, ev.target.value))} aria-label={`Fin de ${e.label}`} /></td>
          <td className="text-right">{e.used ? e.used.toLocaleString("fr-FR") : <span className="muted">0</span>}</td>
          <td className="text-right"><button type="button" className="btn-sm btn-danger" disabled={pending} onClick={() => { if (!e.used) { if (confirm(`Supprimer « ${e.label} » ? Aucun contact n'y est inscrit.`)) run(() => deleteEvent(e.id, ""), () => `« ${e.label} » supprimé`); return; } setDel(e); setRepl(""); }}>Supprimer</button></td></tr>)}</tbody></table></div>
      <div className="mt-3.5 flex flex-wrap items-center gap-2"><input className="input w-auto min-w-[240px]" placeholder="Nouvel événement" value={newLab} onChange={(e) => setNewLab(e.target.value)} aria-label="Nouvel événement" onKeyDown={(e) => { if (e.key === "Enter" && newLab.trim()) add(); }} />{colSel(newCol, setNewCol, "Couleur du nouvel événement")}<input type="date" className="input w-auto" value={newFrom} onChange={(e) => setNewFrom(e.target.value)} aria-label="Date de début" /><input type="date" className="input w-auto" value={newTo} onChange={(e) => setNewTo(e.target.value)} aria-label="Date de fin" /><button type="button" className="btn btn-primary btn-sm" disabled={pending || !newLab.trim()} onClick={add}>+ Ajouter</button></div>
      <div className="muted mt-2 text-xs">Renommer change le libellé partout. Supprimer un événement utilisé réinscrit ses contacts sur l'événement de votre choix (ou les désinscrit). Les photos de salon se gèrent depuis l'onglet Events.</div>
      {del && (
        <div className="scrim" onClick={() => setDel(null)}><div className="card fixed left-1/2 top-1/3 z-50 w-[420px] max-w-[92vw] -translate-x-1/2" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Supprimer ${del.label}`}>
          <h3 className="font-semibold text-[var(--navy)]">Supprimer « {del.label} »</h3>
          <p className="mt-2 text-sm"><b>{del.used}</b> contact{del.used > 1 ? "s" : ""} {del.used > 1 ? "sont inscrits" : "est inscrit"} à cet événement. Par quoi le remplacer ?</p>
          <select className="input mt-2" value={repl} onChange={(e) => setRepl(e.target.value)}><option value="">Aucun événement</option>{items.filter((x) => x.id !== del.id).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
          <div className="mt-3 flex justify-end gap-2"><button type="button" className="btn" onClick={() => setDel(null)}>Annuler</button><button type="button" className="btn btn-danger" disabled={pending} onClick={() => { const d = del; setDel(null); run(() => deleteEvent(d.id, repl), (r) => `« ${d.label} » supprimé · ${r.moved} inscription(s) déplacée(s)`); }}>Remplacer et supprimer</button></div>
        </div></div>
      )}
    </section>
  );
}
