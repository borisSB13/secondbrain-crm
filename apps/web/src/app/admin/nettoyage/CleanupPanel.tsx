"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { purgeTestRecords } from "@/app/actions/admin";
import { fmtDate, ownerName } from "@/lib/format";

export type TestAccount = { id: string; name: string; owner: string; by: string; at: string; contacts: number; interactions: number; deals: number };
export type TestContact = { id: string; name: string; title: string; accountId: string; account: string; by: string; at: string; interactions: number; inList: boolean };

/** Liste à cocher des fiches créées dans l'app ; suppression logique en bloc avec confirmation. */
export default function CleanupPanel({ accounts, contacts }: { accounts: TestAccount[]; contacts: TestContact[] }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [msg, setMsg] = useState("");
  const [selA, setSelA] = useState<Set<string>>(new Set()); const [selC, setSelC] = useState<Set<string>>(new Set());
  const toggle = (set: Set<string>, id: string, fn: (s: Set<string>) => void) => { const n = new Set(set); if (n.has(id)) n.delete(id); else n.add(id); fn(n); };
  const all = () => { setSelA(new Set(accounts.map((a) => a.id))); setSelC(new Set(contacts.map((c) => c.id))); };
  // un compte coché entraîne ses contacts listés ici ; les autres contacts du compte sont comptés et supprimés aussi
  const cOnly = contacts.filter((c) => selC.has(c.id) && !selA.has(c.accountId)).length; // contacts cochés hors comptes cochés
  const n = selA.size + cOnly;
  const run = () => {
    const extra = accounts.filter((a) => selA.has(a.id)).reduce((s, a) => s + a.contacts, 0);
    if (!confirm(`Supprimer ${selA.size} compte(s) et ${cOnly} contact(s)${extra ? ` (plus les ${extra} contact(s) rattachés aux comptes cochés)` : ""} ? Les notes, deals et entrées de cold call liés sont supprimés avec eux. Suppression logique, journalisée.`)) return;
    start(async () => { const r = await purgeTestRecords([...selA], [...selC]); setMsg(r.ok ? `${r.accounts} compte(s), ${r.contacts} contact(s), ${r.interactions} interaction(s), ${r.deals} deal(s) supprimés.` : r.error); setSelA(new Set()); setSelC(new Set()); router.refresh(); });
  };
  return (
    <section className="card">
      <h1 className="text-xl font-semibold text-[var(--navy)]">Fiches de test</h1>
      <p className="muted mt-1 text-sm">Comptes et contacts <b>créés à la main dans l’application</b> (ni l’import JSON, ni les imports de fichiers), d’après le journal d’audit. Cochez ceux qui servaient aux essais puis supprimez-les d’un coup : suppression logique (récupérable en base), journalisée, qui entraîne les notes, deals et entrées de cold call rattachés.</p>
      {msg && <div className="mt-2 rounded-lg border border-[var(--line)] bg-zinc-50 px-3 py-1.5 text-sm">{msg}</div>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className="btn-sm" onClick={all} disabled={!accounts.length && !contacts.length}>Tout cocher</button>
        <button type="button" className="btn-sm" onClick={() => { setSelA(new Set()); setSelC(new Set()); }} disabled={!n}>Tout décocher</button>
        <span className="flex-1" />
        <button type="button" className="btn-danger" disabled={!n || pending} onClick={run}>{pending ? "Suppression…" : `Supprimer la sélection (${n})`}</button>
      </div>
      <h2 className="mt-4 font-semibold">Comptes créés dans l’app · {accounts.length}</h2>
      {accounts.length ? <table className="mt-1 w-full text-[12.5px]"><thead><tr><th /><th>Compte</th><th>Owner</th><th>Créé par</th><th>Le</th><th className="text-right">Contacts</th><th className="text-right">Notes</th><th className="text-right">Deals</th></tr></thead>
        <tbody>{accounts.map((a) => <tr key={a.id}><td><input type="checkbox" checked={selA.has(a.id)} onChange={() => toggle(selA, a.id, setSelA)} aria-label={`Sélectionner ${a.name}`} /></td><td className="font-medium"><a className="underline" href={`/comptes/${a.id}`} target="_blank" rel="noreferrer">{a.name}</a></td><td>{ownerName(a.owner)}</td><td>{ownerName(a.by) || a.by || "—"}</td><td>{fmtDate(a.at)}</td><td className="text-right">{a.contacts}</td><td className="text-right">{a.interactions}</td><td className="text-right">{a.deals}</td></tr>)}</tbody></table> : <p className="muted mt-1 text-sm">Aucun.</p>}
      <h2 className="mt-5 font-semibold">Contacts créés dans l’app · {contacts.length}</h2>
      {contacts.length ? <table className="mt-1 w-full text-[12.5px]"><thead><tr><th /><th>Contact</th><th>Compte</th><th>Créé par</th><th>Le</th><th className="text-right">Notes</th><th>Cold call</th></tr></thead>
        <tbody>{contacts.map((c) => <tr key={c.id} className={selA.has(c.accountId) ? "opacity-50" : ""}><td><input type="checkbox" checked={selC.has(c.id) || selA.has(c.accountId)} disabled={selA.has(c.accountId)} onChange={() => toggle(selC, c.id, setSelC)} aria-label={`Sélectionner ${c.name}`} /></td><td className="font-medium"><a className="underline" href={`/contacts?c=${c.id}`} target="_blank" rel="noreferrer">{c.name}</a>{c.title && <span className="muted"> · {c.title}</span>}</td><td>{c.account}</td><td>{ownerName(c.by) || c.by || "—"}</td><td>{fmtDate(c.at)}</td><td className="text-right">{c.interactions}</td><td>{c.inList ? "oui" : ""}</td></tr>)}</tbody></table> : <p className="muted mt-1 text-sm">Aucun.</p>}
    </section>
  );
}
