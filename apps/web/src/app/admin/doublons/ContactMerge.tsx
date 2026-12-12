"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CT_MERGE_FIELDS, norm, type MergePick } from "@sbcrm/core";
import { useIndex } from "@/components/useIndex";
import MergeTable from "./MergeTable";
import { contactsForMerge, mergeContacts, type MergeContactView } from "@/app/actions/merge";

type Ct = { id: string; fn: string; ln: string; an: string; em: string; ti: string };
type Dup = { id: string; name: string; account: string; title: string; email: string };

/** Fusion de contacts (viewCtMerge + cmHTML) : deux fiches, comparaison champ par champ, doublons probables. */
export default function ContactMerge({ dups }: { dups: Dup[][] }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const { rows } = useIndex<Ct>("/api/contacts/index");
  const [a, setA] = useState<string>(""); const [b, setB] = useState<string>(""); const [qa, setQa] = useState(""); const [qb, setQb] = useState("");
  const [cmp, setCmp] = useState<{ a: MergeContactView; b: MergeContactView; defaults: Record<string, MergePick> } | null>(null);
  const [picks, setPicks] = useState<Record<string, MergePick>>({}); const [err, setErr] = useState(""); const [msg, setMsg] = useState("");
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const label = (c: Ct | Dup | undefined) => c ? ("fn" in c ? <><b>{c.fn} {c.ln}</b> <span className="muted">· {c.an}{c.ti ? ` · ${c.ti}` : ""}{c.em ? ` · ${c.em}` : ""}</span></> : <><b>{c.name}</b> <span className="muted">· {c.account}{c.title ? ` · ${c.title}` : ""}{c.email ? ` · ${c.email}` : ""}</span></>) : null;
  const results = (q: string) => { const nq = norm(q); if (!nq) return []; return rows.filter((r) => norm(`${r.fn} ${r.ln} ${r.em}`).includes(nq)).slice(0, 8); };
  const compare = (x: string, y: string) => { setMsg(""); setErr(""); setCmp(null); setPicks({}); if (!x || !y) return; if (x === y) { setErr("Choisis deux contacts différents."); return; } start(async () => { const r = await contactsForMerge(x, y); if (r.ok) setCmp(r); else setErr(r.error); }); };
  const open = (x: string, y: string) => { setA(x); setB(y); compare(x, y); window.scrollTo({ top: document.getElementById("ct-merge")?.offsetTop ?? 0, behavior: "smooth" }); };
  const swap = () => { setA(b); setB(a); compare(b, a); };
  const reset = () => { setA(""); setB(""); setQa(""); setQb(""); setCmp(null); setPicks({}); setErr(""); setMsg(""); };
  const run = () => { if (!cmp) return; start(async () => { const r = await mergeContacts(cmp.a.id, cmp.b.id, picks); if (!r.ok) { setErr(r.error); return; } setMsg(`${cmp.b.fields.firstName} ${cmp.b.fields.lastName} fusionné dans ${cmp.a.fields.firstName} ${cmp.a.fields.lastName}.`); setA(""); setB(""); setCmp(null); router.refresh(); }); };
  const picker = (side: "a" | "b", lbl: string, id: string, q: string, setQ: (v: string) => void, set: (v: string) => void) => (
    <div className="relative min-w-[240px] flex-1"><label className="label">{lbl}</label>
      {id ? <div className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-zinc-50 px-2 py-1.5 text-[12.5px]"><span className="min-w-0 flex-1 truncate">{label(byId.get(id))}</span><button type="button" className="xclose ml-auto" onClick={() => { set(""); setCmp(null); }} aria-label="Retirer">×</button></div>
        : <><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, prénom ou email" autoComplete="off" aria-label={lbl} />
          {q && <div className="absolute z-20 mt-1 w-full rounded-lg border border-[var(--line)] bg-white p-1 shadow-lg">{results(q).map((r) => <div key={r.id} className="ppick-it" onClick={() => { set(r.id); setQ(""); compare(side === "a" ? r.id : a, side === "b" ? r.id : b); }}>{label(r)}</div>)}{!results(q).length && <div className="muted px-2 py-1 text-xs">Aucun contact</div>}</div>}</>}
    </div>
  );
  const shown = dups.slice(0, 40);
  return (
    <section className="card" id="ct-merge">
      <h1 className="text-xl font-semibold text-[var(--navy)]">Fusion de contacts</h1>
      <div className="muted mb-3 text-[12.5px]">Choisis deux fiches : tu compareras ensuite champ par champ ce que tu gardes. La fiche conservée récupère l'historique, les événements, les rencontres en salon et les listes de cold call de l'autre, qui est supprimée.</div>
      <div className="flex flex-wrap items-start gap-3">{picker("a", "Contact conservé", a, qa, setQa, setA)}<button type="button" className="btn-sm mt-6" onClick={swap} title="Inverser" disabled={!a && !b}>⇄</button>{picker("b", "Contact absorbé (sera supprimé)", b, qb, setQb, setB)}</div>
      {err && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-[var(--red)]">{err}</div>}
      {msg && <div className="mt-3 rounded-lg border border-emerald-200 bg-[var(--green-soft)] px-3 py-2 text-sm text-[var(--green-dark)]">{msg}</div>}
      {cmp && (
        <div className="mt-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">Fiche conservée : <b>{cmp.a.fields.firstName} {cmp.a.fields.lastName}</b> <span className="muted">({cmp.a.nix} interaction{cmp.a.nix > 1 ? "s" : ""})</span><button type="button" className="btn-sm" onClick={swap}>⇄ Conserver plutôt {cmp.b.fields.firstName} {cmp.b.fields.lastName}</button></div>
          <MergeTable fields={CT_MERGE_FIELDS} a={cmp.a.fields} b={cmp.b.fields} nameA={`${cmp.a.fields.firstName} ${cmp.a.fields.lastName}`} nameB={`${cmp.b.fields.firstName} ${cmp.b.fields.lastName}`} picks={picks} defaults={cmp.defaults} onPick={(k, v) => setPicks({ ...picks, [k]: v })} />
          <div className="muted mt-2 text-xs">Fusionnés automatiquement : événements ({[...new Set([...cmp.a.events, ...cmp.b.events])].join(", ") || "aucun"}), historique ({cmp.a.nix + cmp.b.nix} interactions), listes de cold call, numéros signalés faux et recherches FullEnrich. La fiche de {cmp.b.fields.firstName} {cmp.b.fields.lastName} est ensuite supprimée.</div>
        </div>
      )}
      <div className="mt-4 flex justify-end gap-2"><button type="button" className="btn" onClick={reset}>Réinitialiser</button><button type="button" className="btn btn-primary" disabled={!cmp || pending} onClick={run}>{cmp ? "Fusionner" : "Comparer et fusionner"}</button></div>
      <h3 className="mb-1.5 mt-5 text-[13px] font-semibold text-[var(--navy)]">Doublons probables · même prénom et nom <span className="muted font-normal">({dups.length})</span></h3>
      {shown.length ? <div className="flex flex-col gap-1.5">{shown.map((g) => <div key={g[0].id} className="flex items-center gap-3 rounded-lg border border-[var(--line)] px-3 py-2 text-[12.5px]"><div className="min-w-0 flex-1">{g.map((c) => <div key={c.id} className="truncate">{label(c)}</div>)}</div><button type="button" className="btn-sm" onClick={() => open(g[0].id, g[1].id)}>Comparer</button></div>)}{dups.length > shown.length && <div className="muted text-xs">… et {dups.length - shown.length} autres. Utilise la recherche ci-dessus pour les retrouver.</div>}</div> : <div className="muted text-[12.5px]">Aucun doublon évident.</div>}
    </section>
  );
}
