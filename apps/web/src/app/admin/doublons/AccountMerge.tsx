"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ACC_MERGE_FIELDS, type MergePick } from "@sbcrm/core";
import AccountPicker from "@/components/AccountPicker";
import MergeTable from "./MergeTable";
import { accountsForMerge, mergeAccounts, type MergeAccountView, type ContactDupPair } from "@/app/actions/merge";

/** Fusion de comptes (viewMerge) : compte conservé / absorbé, champs à garder, doublons de contacts entre les deux. */
export default function AccountMerge() {
  const router = useRouter(); const [pending, start] = useTransition();
  const [a, setA] = useState<string | null>(null); const [b, setB] = useState<string | null>(null);
  const [cmp, setCmp] = useState<{ a: MergeAccountView; b: MergeAccountView; defaults: Record<string, MergePick>; dups: ContactDupPair[] } | null>(null);
  const [picks, setPicks] = useState<Record<string, MergePick>>({}); const [dupAct, setDupAct] = useState<Record<string, "merge" | "keep">>({});
  const [err, setErr] = useState(""); const [msg, setMsg] = useState("");
  const load = (x: string | null, y: string | null) => { setCmp(null); setPicks({}); setDupAct({}); setErr(""); if (!x || !y) return; if (x === y) { setErr("Choisissez deux comptes différents."); return; } start(async () => { const r = await accountsForMerge(x, y); if (r.ok) setCmp(r); else setErr(r.error); }); };
  const pick = (side: "a" | "b", id: string) => { const nx = side === "a" ? id : a, ny = side === "b" ? id : b; setA(nx); setB(ny); load(nx, ny); };
  const swap = () => { const nx = b, ny = a; setA(nx); setB(ny); load(nx, ny); };
  const reset = () => { setA(null); setB(null); setCmp(null); setPicks({}); setDupAct({}); setErr(""); setMsg(""); };
  const run = () => {
    if (!cmp) return; const n = cmp.b.nc, dups = cmp.dups.filter((d) => (dupAct[d.b.id] ?? "merge") === "merge").length;
    if (!confirm(`« ${cmp.b.name} » va être fusionné dans « ${cmp.a.name} » puis supprimé.\n\n• ${n - dups} contact(s) rattaché(s) à ${cmp.a.name}\n• ${dups} doublon(s) fusionné(s) en une seule fiche\n• Les champs choisis sont appliqués à ${cmp.a.name}\n\nCette opération ne peut pas être annulée automatiquement.`)) return;
    start(async () => { const r = await mergeAccounts(cmp.a.id, cmp.b.id, picks, dupAct); if (!r.ok) { setErr(r.error); return; } setMsg(`« ${cmp.b.name} » fusionné dans « ${cmp.a.name} » : ${r.moved} contact(s) rattaché(s), ${r.merged} doublon(s) fusionné(s).`); setA(null); setB(null); setCmp(null); router.refresh(); });
  };
  const nMove = cmp ? cmp.b.nc - cmp.dups.filter((d) => (dupAct[d.b.id] ?? "merge") === "merge").length : 0;
  return (
    <section className="card">
      <h1 className="text-xl font-semibold text-[var(--navy)]">Fusion de comptes</h1>
      <div className="muted mb-3 text-[12.5px]">Le compte conservé garde son identifiant, ses interactions et ses liens. Le compte absorbé disparaît : ses contacts, interactions et notes Notion passent sur le compte conservé.</div>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-[240px] flex-1"><label className="label">Compte conservé</label><AccountPicker value={a} onPick={(id) => pick("a", id)} label="Compte conservé" placeholder="Rechercher un compte" />{cmp && <div className="muted mt-1 text-[11.5px]">{cmp.a.sub} · {cmp.a.fields.status}</div>}</div>
        <button type="button" className="btn-sm mt-6" onClick={swap} title="Inverser" disabled={!a && !b}>⇄</button>
        <div className="min-w-[240px] flex-1"><label className="label">Compte absorbé (sera supprimé)</label><AccountPicker value={b} onPick={(id) => pick("b", id)} label="Compte absorbé" placeholder="Rechercher un compte" />{cmp && <div className="muted mt-1 text-[11.5px]">{cmp.b.sub} · {cmp.b.fields.status}</div>}</div>
      </div>
      {err && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-[var(--red)]">{err}</div>}
      {msg && <div className="mt-3 rounded-lg border border-emerald-200 bg-[var(--green-soft)] px-3 py-2 text-sm text-[var(--green-dark)]">{msg}</div>}
      {pending && !cmp && a && b && <div className="muted mt-3 text-sm">Comparaison…</div>}
      {cmp && (
        <>
          <MergeTable fields={ACC_MERGE_FIELDS} a={cmp.a.fields} b={cmp.b.fields} nameA={cmp.a.name} nameB={cmp.b.name} picks={picks} defaults={cmp.defaults} onPick={(k, v) => setPicks({ ...picks, [k]: v })} />
          {(cmp.a.np || cmp.b.np) ? <div className="muted mt-2 text-xs">Fiches Notion liées : toutes sont conservées ({cmp.a.np + cmp.b.np}).</div> : null}
          <h3 className="mt-5 text-[15px] font-semibold text-[var(--navy)]">Contacts <span className="muted text-xs font-normal">{cmp.b.nc} contact{cmp.b.nc > 1 ? "s" : ""} de {cmp.b.name} · {nMove} rattaché{nMove > 1 ? "s" : ""} tel{nMove > 1 ? "s" : ""} quel{nMove > 1 ? "s" : ""} à {cmp.a.name}</span></h3>
          {cmp.dups.length ? (
            <>
              <div className="mt-2 rounded-lg border border-amber-200 bg-[var(--amber-soft)] px-3 py-2 text-sm">⚠ <b>{cmp.dups.length} doublon{cmp.dups.length > 1 ? "s" : ""} détecté{cmp.dups.length > 1 ? "s" : ""}</b> entre les deux comptes. Par défaut, chaque paire est fusionnée en une seule fiche : celle de {cmp.a.name} est gardée, complétée avec les champs vides de l'autre, et récupère son historique.</div>
              <div className="mt-2 overflow-x-auto"><table className="w-full text-[12.5px]"><thead><tr><th>Contact de {cmp.b.name}</th><th>Doublon dans {cmp.a.name}</th><th>Détecté par</th><th>Action</th></tr></thead>
                <tbody>{cmp.dups.map((d) => <tr key={d.b.id}><td><b>{d.b.name}</b><div className="muted text-[11px]">{d.b.title}{d.b.email ? ` · ${d.b.email}` : ""}</div></td><td><b>{d.a.name}</b><div className="muted text-[11px]">{d.a.title}{d.a.email ? ` · ${d.a.email}` : ""}</div></td><td>{d.why}</td>
                  <td><select className="input w-auto py-1 text-xs" value={dupAct[d.b.id] ?? "merge"} onChange={(e) => setDupAct({ ...dupAct, [d.b.id]: e.target.value as "merge" | "keep" })}><option value="merge">Fusionner en une fiche</option><option value="keep">Garder les deux fiches</option></select></td></tr>)}</tbody></table></div>
            </>
          ) : <div className="mt-2 rounded-lg border border-emerald-200 bg-[var(--green-soft)] px-3 py-2 text-sm text-[var(--green-dark)]">Aucun doublon de contact entre les deux comptes.</div>}
          <div className="mt-4 flex justify-end gap-2"><button type="button" className="btn" onClick={reset}>Réinitialiser</button><button type="button" className="btn btn-primary" disabled={pending} onClick={run}>Fusionner « {cmp.b.name} » dans « {cmp.a.name} »</button></div>
        </>
      )}
    </section>
  );
}
