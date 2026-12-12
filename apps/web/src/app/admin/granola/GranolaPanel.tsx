"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AccountPicker from "@/components/AccountPicker";
import { fmtDate } from "@/lib/format";
import { syncGranolaNow, attachGranolaMeeting, skipGranolaMeeting } from "@/app/actions/integrations";

type Pending = { id: string; date: string; title: string; emails: string[]; by: string; why: string; accountId: string | null; accountName: string };
type Done = { id: string; date: string; title: string; accountId: string; accountName: string; contacts: string; notionUrl: string };

/** Granola (viewGranolaAdmin) : KPIs, « Synchroniser maintenant », file « À rattacher », dernières notes créées. */
export default function GranolaPanel({ meName, connected, others, last, doneTotal, pending, done }: { me: string; meName: string; connected: boolean; others: { name: string; connected: boolean }[]; last: string; doneTotal: number; pending: Pending[]; done: Done[] }) {
  const router = useRouter(); const [busy, start] = useTransition(); const [msg, setMsg] = useState("");
  const [pick, setPick] = useState<Record<string, { id: string; name: string }>>({});
  const sync = () => start(async () => { const r = await syncGranolaNow(); setMsg(r.error ? r.error : `${r.fetched} réunion${r.fetched > 1 ? "s" : ""} lue${r.fetched > 1 ? "s" : ""} · ${r.created} RDV créé${r.created > 1 ? "s" : ""} · ${r.attached} rattaché${r.attached > 1 ? "s" : ""} à une interaction existante · ${r.pending} à rattacher · ${r.skipped} interne${r.skipped > 1 ? "s" : ""}`); router.refresh(); });
  const attach = (p: Pending) => { const a = pick[p.id] ?? (p.accountId ? { id: p.accountId, name: p.accountName } : null); if (!a) { setMsg("Choisis un compte pour cette réunion."); return; } start(async () => { const r = await attachGranolaMeeting(p.id, a.id); setMsg(r.ok ? `RDV enregistré sur ${a.name}.` : r.error); router.refresh(); }); };
  const skip = (p: Pending) => start(async () => { await skipGranolaMeeting(p.id); router.refresh(); });
  return (
    <div className="flex flex-col gap-4">
      <section className="card">
        <h1 className="text-xl font-semibold text-[var(--navy)]">Granola</h1>
        <p className="mb-3 text-[13px] leading-relaxed">Toutes les 3 heures, l'app lit tes nouvelles réunions Granola, reconnaît le client à partir des participants (email du contact, sinon domaine de la société), enregistre un <b>RDV</b> avec le <b>résumé Granola</b> (pas la transcription) sur les contacts présents, et le rattache à l'interaction manuelle du même jour si elle existe déjà. Les réunions internes sont ignorées ; celles dont le client n'est pas reconnu attendent ci-dessous. La note Notion sera créée automatiquement dès que l'accès en écriture Notion sera configuré.</p>
        <div className="kpis">
          <div className="kpi accent"><div className="lab">Connecteur Granola</div><div className="val text-base">{connected ? "Connecté" : "Non connecté"}</div><div className="det">compte de {meName}{others.map((o) => ` · ${o.name} : ${o.connected ? "connecté" : "non connecté"}`).join("")}</div></div>
          <div className="kpi"><div className="lab">Dernière analyse</div><div className="val text-base">{last ? new Date(last).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "jamais"}</div><div className="det">puis toutes les 3 h (job planifié)</div></div>
          <div className="kpi"><div className="lab">RDV créés</div><div className="val">{doneTotal}</div><div className="det">Boris et Paul</div></div>
          <div className="kpi"><div className="lab">À rattacher</div><div className="val">{pending.length}</div><div className="det">client non reconnu</div></div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5"><button type="button" className="btn btn-primary" disabled={busy || !connected} onClick={sync}>{busy ? "Analyse en cours…" : "↻ Synchroniser maintenant"}</button><span className="muted text-xs">{msg}</span></div>
        <div className="muted mt-2 text-xs">Premier passage : les 3 dernières semaines (30 réunions au plus par passage). Chacun enregistre sa clé personnelle Granola dans <Link className="link" href="/profil">Mon profil</Link>.</div>
      </section>
      <section className="card">
        <h2 className="font-semibold text-[var(--navy)]">À rattacher <span className="muted text-xs font-normal">{pending.length}</span></h2>
        {pending.length ? <div className="mt-2 overflow-x-auto"><table className="w-full text-[12.5px]"><thead><tr><th>Date</th><th>Réunion</th><th>Compte</th><th></th></tr></thead>
          <tbody>{pending.map((p) => <tr key={p.id}><td className="whitespace-nowrap">{fmtDate(p.date)}</td><td><b>{p.title}</b><div className="muted text-[11.5px]">{p.emails.slice(0, 4).join(", ")}{p.emails.length > 4 ? "…" : ""} · {p.by}</div><div className="text-[11.5px] text-[#B45309]">{p.why}</div></td>
            <td className="min-w-[220px]"><AccountPicker value={pick[p.id]?.id ?? p.accountId} name={pick[p.id]?.name ?? p.accountName} onPick={(id, name) => setPick({ ...pick, [p.id]: { id, name } })} placeholder="Compte…" /></td>
            <td className="whitespace-nowrap"><button type="button" className="btn-sm btn-primary" disabled={busy} onClick={() => attach(p)}>Enregistrer le RDV</button> <button type="button" className="btn-sm" disabled={busy} onClick={() => skip(p)}>Ignorer</button></td></tr>)}</tbody></table></div>
          : <div className="muted mt-1 text-sm">Rien à rattacher.</div>}
      </section>
      <section className="card">
        <h2 className="font-semibold text-[var(--navy)]">Dernières réunions traitées</h2>
        {done.length ? <div className="mt-2 overflow-x-auto"><table className="w-full text-[12.5px]"><thead><tr><th>Date</th><th>Réunion</th><th>Compte</th><th>Contacts</th><th></th></tr></thead>
          <tbody>{done.map((d) => <tr key={d.id}><td className="whitespace-nowrap">{fmtDate(d.date)}</td><td>{d.title}</td><td>{d.accountId ? <Link className="link" href={`/comptes/${d.accountId}`}>{d.accountName}</Link> : ""}</td><td>{d.contacts}</td><td>{/^https:\/\//.test(d.notionUrl) ? <a className="link" href={d.notionUrl} target="_blank" rel="noopener">Notion ↗</a> : ""}</td></tr>)}</tbody></table></div>
          : <div className="muted mt-1 text-sm">Aucune réunion encore traitée depuis Granola.</div>}
      </section>
    </div>
  );
}
