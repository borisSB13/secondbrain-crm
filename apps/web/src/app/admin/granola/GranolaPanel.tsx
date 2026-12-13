"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AccountPicker from "@/components/AccountPicker";
import { fmtDate } from "@/lib/format";
import { syncGranolaNow, attachGranolaMeeting, appendGranolaMeeting, skipGranolaMeeting } from "@/app/actions/integrations";

type Pending = { id: string; status: string; date: string; title: string; emails: string[]; by: string; why: string; accountId: string | null; accountName: string; ixTitle: string };
type Done = { id: string; date: string; title: string; accountId: string; accountName: string; contacts: string; notionUrl: string };

/** Granola (viewGranolaAdmin) : KPIs, « Synchroniser maintenant », file « À rattacher », dernières notes créées. */
export default function GranolaPanel({ meName, connected, others, last, doneTotal, pending: all, done, webhook }: { me: string; meName: string; connected: boolean; others: { name: string; connected: boolean }[]; last: string; doneTotal: number; pending: Pending[]; done: Done[]; webhook: boolean }) {
  const pending = all.filter((p) => p.status === "pending"), proposed = all.filter((p) => p.status === "proposed");
  const router = useRouter(); const [busy, start] = useTransition(); const [msg, setMsg] = useState("");
  const [pick, setPick] = useState<Record<string, { id: string; name: string }>>({});
  const sync = () => start(async () => { const r = await syncGranolaNow(); setMsg(r.error ? r.error : `${r.fetched} nouvelle${r.fetched > 1 ? "s" : ""} réunion${r.fetched > 1 ? "s" : ""} · ${r.created} RDV créé${r.created > 1 ? "s" : ""} · ${r.proposed} à ajouter à une note existante · ${r.pending} à rattacher · ${r.skipped} interne${r.skipped > 1 ? "s" : ""}`); router.refresh(); });
  const append = (p: Pending) => start(async () => { const r = await appendGranolaMeeting(p.id); setMsg(r.ok ? "Résumé ajouté à la note existante." : r.error); router.refresh(); });
  const attach = (p: Pending) => { const a = pick[p.id] ?? (p.accountId ? { id: p.accountId, name: p.accountName } : null); if (!a) { setMsg("Choisis un compte pour cette réunion."); return; } start(async () => { const r = await attachGranolaMeeting(p.id, a.id); setMsg(r.ok ? `RDV enregistré sur ${a.name}.` : r.error); router.refresh(); }); };
  const skip = (p: Pending) => start(async () => { await skipGranolaMeeting(p.id); router.refresh(); });
  return (
    <div className="flex flex-col gap-4">
      <section className="card">
        <h1 className="text-xl font-semibold text-[var(--navy)]">Granola</h1>
        <p className="mb-3 text-[13px] leading-relaxed">Dès qu'un résumé Granola est prêt (webhook) et au plus tard 15 minutes après, pendant que tu utilises l'app, le CRM lit la réunion, reconnaît le client à partir des participants (email du contact, sinon domaine de la société) et crée un <b>RDV</b> avec le <b>résumé Granola</b> (pas la transcription) sur le compte, avec les contacts présents. S'il existe déjà une note ce jour-là sur ce compte, rien n'est écrit : la réunion attend ci-dessous (et sur la fiche du compte) pour <b>ajouter le résumé à cette note</b> ou créer un RDV séparé. Les réunions internes sont ignorées ; celles dont le client n'est pas reconnu attendent dans « À rattacher ».</p>
        <div className="kpis">
          <div className="kpi accent"><div className="lab">Connecteur Granola</div><div className="val text-base">{connected ? "Connecté" : "Non connecté"}</div><div className="det">compte de {meName}{others.map((o) => ` · ${o.name} : ${o.connected ? "connecté" : "non connecté"}`).join("")}</div></div>
          <div className="kpi"><div className="lab">Dernière analyse</div><div className="val text-base">{last ? new Date(last).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "jamais"}</div><div className="det">{webhook ? "webhook actif · " : "webhook non configuré · "}toutes les 15 min à l'usage</div></div>
          <div className="kpi"><div className="lab">RDV créés</div><div className="val">{doneTotal}</div><div className="det">Boris et Paul</div></div>
          <div className="kpi"><div className="lab">À traiter</div><div className="val">{pending.length + proposed.length}</div><div className="det">{proposed.length} à ajouter à une note · {pending.length} client non reconnu</div></div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5"><button type="button" className="btn btn-primary" disabled={busy || !connected} onClick={sync}>{busy ? "Analyse en cours…" : "↻ Synchroniser maintenant"}</button><span className="muted text-xs">{msg}</span></div>
        <div className="muted mt-2 text-xs">Premier passage : les 3 dernières semaines (30 réunions au plus par passage). Chacun enregistre sa clé personnelle Granola dans <Link className="link" href="/profil">Mon profil</Link>.</div>
      </section>
      <section className="card">
        <h2 className="font-semibold text-[var(--navy)]">Résumés à ajouter à une note existante <span className="muted text-xs font-normal">{proposed.length}</span></h2>
        {proposed.length ? <div className="mt-2 overflow-x-auto"><table className="w-full text-[12.5px]"><thead><tr><th>Date</th><th>Réunion</th><th>Compte</th><th>Note existante</th><th></th></tr></thead>
          <tbody>{proposed.map((p) => <tr key={p.id}><td className="whitespace-nowrap">{fmtDate(p.date)}</td><td><b>{p.title}</b><div className="muted text-[11.5px]">{p.emails.slice(0, 4).join(", ")}{p.emails.length > 4 ? "…" : ""} · {p.by}</div></td>
            <td>{p.accountId ? <Link className="link" href={`/comptes/${p.accountId}`}>{p.accountName}</Link> : ""}</td><td>{p.ixTitle}</td>
            <td className="whitespace-nowrap"><button type="button" className="btn-sm btn-primary" disabled={busy} onClick={() => append(p)}>Ajouter à la note</button> <button type="button" className="btn-sm" disabled={busy} onClick={() => attach(p)}>RDV séparé</button> <button type="button" className="btn-sm" disabled={busy} onClick={() => skip(p)}>Ignorer</button></td></tr>)}</tbody></table></div>
          : <div className="muted mt-1 text-sm">Aucune proposition en attente.</div>}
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
