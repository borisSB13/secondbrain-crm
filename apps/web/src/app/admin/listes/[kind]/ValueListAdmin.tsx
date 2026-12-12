"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { renameValue, setValueColor, moveValue, addValue, deleteValue, mergeValues, type ListKind } from "@/app/actions/admin";

export type VItem = { value: string; label: string; color: string; isSystem: boolean; used: number };
export const PAL_LAB: [string, string][] = [["s-grey", "Gris"], ["s-navy", "Bleu"], ["s-amber", "Ambre"], ["s-green", "Vert clair"], ["s-solid", "Vert"], ["s-red", "Rouge"], ["s-purple", "Violet"], ["s-teal", "Turquoise"], ["s-orange", "Orange"]];

/** Table d'une liste de valeurs : ordre ↑↓, renommage, couleur, compteur, suppression avec remplacement, fusion, ajout. */
export default function ValueListAdmin({ kind, title, items, usedLabel }: { kind: ListKind; title: string; items: VItem[]; usedLabel: string }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [msg, setMsg] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set()); const [newLab, setNewLab] = useState(""); const [newCol, setNewCol] = useState("s-navy");
  const [del, setDel] = useState<VItem | null>(null); const [repl, setRepl] = useState(""); const [mergeInto, setMergeInto] = useState(""); const [merging, setMerging] = useState(false);
  const mergeable = kind === "ct" || kind === "jc"; const none = kind === "jc" || kind === "ap";
  const run = (fn: () => Promise<{ ok: boolean; error?: string } & Record<string, unknown>>, okMsg?: (r: Record<string, unknown>) => string) => start(async () => { const r = await fn(); setMsg(r.ok ? (okMsg ? okMsg(r) : "") : (r.error ?? "Erreur")); router.refresh(); });
  const rename = (it: VItem, v: string) => { const l = v.trim(); if (!l || l === it.label) return; run(() => renameValue(kind, it.value, l), () => `Renommé en « ${l} »`); };
  const askDelete = (it: VItem) => { if (!it.used) { if (confirm(`Supprimer « ${it.label} » ? Aucun élément ne l'utilise.`)) run(() => deleteValue(kind, it.value, ""), () => `« ${it.label} » supprimé`); return; } setDel(it); setRepl(none ? "" : items.find((x) => x.value !== it.value)?.value ?? ""); };
  const selItems = items.filter((x) => sel.has(x.value)); const sys = selItems.filter((x) => x.isSystem);
  const openMerge = () => { if (selItems.length < 2) return; if (sys.length > 1) { setMsg("Impossible de fusionner deux valeurs système entre elles"); return; } setMergeInto(sys[0]?.value ?? selItems.slice().sort((a, b) => b.used - a.used)[0].value); setMerging(true); };
  const colSel = (val: string, onChange: (c: string) => void, label: string) => <select className={`ps w-auto min-w-[120px] ${val || "s-grey"}`} value={val} onChange={(e) => onChange(e.target.value)} aria-label={label}>{PAL_LAB.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</select>;
  return (
    <section className="card">
      <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold text-[var(--navy)]">{title} <span className="muted text-xs font-normal">l'ordre est celui des listes et des filtres</span></h1>
      {msg && <div className="mt-2 rounded-lg border border-[var(--line)] bg-zinc-50 px-3 py-1.5 text-sm">{msg}</div>}
      {mergeable && (sel.size ? <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-[var(--navy)] px-3 py-2 text-sm text-white"><b>{sel.size} sélectionnée{sel.size > 1 ? "s" : ""}</b><span className="flex-1" /><button type="button" className="btn-sm" onClick={() => setSel(new Set())}>Désélectionner</button><button type="button" className="btn-sm" style={{ background: "var(--green)", color: "var(--navy)", borderColor: "var(--green)" }} disabled={sel.size < 2} onClick={openMerge}>Fusionner…</button></div>
        : <div className="muted mt-2 text-xs">Cochez au moins deux valeurs pour les fusionner : les contacts sont réalloués automatiquement.</div>)}
      <div className="mt-3 overflow-x-auto"><table className="w-full text-[12.5px]"><thead><tr>{mergeable && <th className="w-8"></th>}<th className="w-20">Ordre</th><th>Nom</th><th>Couleur</th><th className="text-right">{usedLabel}</th><th></th></tr></thead>
        <tbody>{items.map((it, i) => <tr key={it.value} className={sel.has(it.value) ? "bg-[var(--green-soft)]" : ""}>
          {mergeable && <td><input type="checkbox" checked={sel.has(it.value)} onChange={() => setSel((S) => { const n = new Set(S); if (n.has(it.value)) n.delete(it.value); else n.add(it.value); return n; })} aria-label={`Sélectionner ${it.label} pour fusion`} /></td>}
          <td className="whitespace-nowrap"><button type="button" className="btn-sm" disabled={!i || pending} onClick={() => run(() => moveValue(kind, it.value, -1))} aria-label={`Monter ${it.label}`}>↑</button> <button type="button" className="btn-sm" disabled={i >= items.length - 1 || pending} onClick={() => run(() => moveValue(kind, it.value, 1))} aria-label={`Descendre ${it.label}`}>↓</button></td>
          <td><input className="ci w-64 font-medium" defaultValue={it.label} onBlur={(e) => rename(it, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} aria-label={`Nom de ${it.value}`} />{it.label !== it.value && <div className="muted pl-2 text-[11px]">nom d'origine : {it.value}</div>}</td>
          <td>{colSel(it.color, (c) => run(() => setValueColor(kind, it.value, c)), `Couleur de ${it.label}`)}</td>
          <td className="text-right">{it.used ? it.used.toLocaleString("fr-FR") : <span className="muted">0</span>}</td>
          <td className="text-right">{it.isSystem ? <span className="pill s-grey" title="Utilisé par le dashboard et les automatismes : renommable, non supprimable">système</span> : <button type="button" className="btn-sm btn-danger" disabled={pending} onClick={() => askDelete(it)}>Supprimer</button>}</td></tr>)}</tbody></table></div>
      <div className="mt-3.5 flex flex-wrap items-center gap-2"><input className="input w-auto min-w-[240px]" placeholder="Nouvelle valeur" value={newLab} onChange={(e) => setNewLab(e.target.value)} aria-label="Nouvelle valeur" onKeyDown={(e) => { if (e.key === "Enter" && newLab.trim()) run(() => addValue(kind, newLab, newCol), () => { setNewLab(""); return `« ${newLab.trim()} » ajouté`; }); }} />{colSel(newCol, setNewCol, "Couleur de la nouvelle valeur")}<button type="button" className="btn btn-primary btn-sm" disabled={pending || !newLab.trim()} onClick={() => run(() => addValue(kind, newLab, newCol), () => { setNewLab(""); return `« ${newLab.trim()} » ajouté`; })}>+ Ajouter</button></div>
      <div className="muted mt-2 text-xs">Renommer change le libellé partout, sans modifier les fiches une par une. Supprimer une valeur utilisée la remplace par celle de votre choix sur tous les contacts ou comptes concernés. Les valeurs « système » servent au dashboard et aux automatismes : elles peuvent être renommées mais pas supprimées.</div>
      {del && (
        <div className="scrim" onClick={() => setDel(null)}><div className="card fixed left-1/2 top-1/3 z-50 w-[420px] max-w-[92vw] -translate-x-1/2" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Supprimer ${del.label}`}>
          <h3 className="font-semibold text-[var(--navy)]">Supprimer « {del.label} »</h3>
          <p className="mt-2 text-sm"><b>{del.used}</b> élément{del.used > 1 ? "s" : ""} utilise{del.used > 1 ? "nt" : ""} cette valeur. Par quoi la remplacer ?</p>
          <select className="input mt-2" value={repl} onChange={(e) => setRepl(e.target.value)}>{none && <option value="">Non renseigné</option>}{items.filter((x) => x.value !== del.value).map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select>
          <div className="mt-3 flex justify-end gap-2"><button type="button" className="btn" onClick={() => setDel(null)}>Annuler</button><button type="button" className="btn btn-danger" disabled={pending} onClick={() => { const d = del; setDel(null); run(() => deleteValue(kind, d.value, repl), (r) => `« ${d.label} » supprimé · ${r.moved} fiche(s) réallouée(s)`); }}>Remplacer et supprimer</button></div>
        </div></div>
      )}
      {merging && (
        <div className="scrim" onClick={() => setMerging(false)}><div className="card fixed left-1/2 top-1/3 z-50 w-[460px] max-w-[92vw] -translate-x-1/2" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Fusionner des valeurs">
          <h3 className="font-semibold text-[var(--navy)]">Fusionner {selItems.length} valeurs</h3>
          <p className="mt-2 flex flex-wrap gap-1">{selItems.map((x) => <span key={x.value} className="pill pill-navy">{x.label} · {x.used}</span>)}</p>
          <label className="label mt-3">Conserver</label><select className="input" value={mergeInto} onChange={(e) => setMergeInto(e.target.value)}>{(sys.length ? sys : selItems).map((x) => <option key={x.value} value={x.value}>{x.label} ({x.used} {usedLabel.toLowerCase()})</option>)}</select>
          <p className="muted mt-2 text-xs">Les {selItems.reduce((a, x) => a + x.used, 0).toLocaleString("fr-FR")} fiches concernées seront réallouées automatiquement sur la valeur conservée, et les autres valeurs disparaîtront des listes.{sys.length ? " La valeur système est forcément conservée." : ""}</p>
          <div className="mt-3 flex justify-end gap-2"><button type="button" className="btn" onClick={() => setMerging(false)}>Annuler</button><button type="button" className="btn btn-primary" disabled={pending} onClick={() => { setMerging(false); const ids = [...sel]; setSel(new Set()); run(() => mergeValues(kind, ids, mergeInto), (r) => `${ids.length} valeurs fusionnées · ${r.moved} fiche(s) réallouée(s)`); }}>Fusionner</button></div>
        </div></div>
      )}
    </section>
  );
}
