"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AccountPicker from "@/components/AccountPicker";
import { fmtDate } from "@/lib/format";
import { syncGranolaNow, attachGranolaMeeting, skipGranolaMeeting } from "@/app/actions/integrations";

type Pending = { id: string; date: string; title: string; emails: string[]; by: string; why: string; accountId: string | null; accountName: string };
type Done = { id: string; date: string; title: string; accountId: string; accountName: string; contacts: string; notionUrl: string; db: string };

/** Admin › Granola (spec §7) : indicateurs, « Synchroniser maintenant », réunions à rattacher, dernières notes créées. */
export default function GranolaPanel({ meName, connected, others, last, doneTotal, pending, done, webhook, notion }: { me: string; meName: string; connected: boolean; others: { name: string; connected: boolean }[]; last: string; doneTotal: number; pending: Pending[]; done: Done[]; webhook: boolean; notion: boolean }) {
  const router = useRouter(); const [busy, start] = useTransition(); const [msg, setMsg] = useState(""); const [stage, setStage] = useState("");
  const [pick, setPick] = useState<Record<string, { id: string; name: string }>>({});
  const [row, setRow] = useState("");
  const sync = () => { setStage("Lecture des réunions Granola, puis création des notes Notion…"); setMsg(""); start(async () => { const r = await syncGranolaNow(); setStage(""); setMsg(r.error ? r.error : r.message ?? ""); router.refresh(); }); };
  const attach = (p: Pending) => { const a = pick[p.id] ?? (p.accountId ? { id: p.accountId, name: p.accountName } : null); if (!a) { setMsg("Choisis un compte pour cette réunion."); return; } setRow(p.id); setStage(`Création de la note Notion · ${a.name}…`); start(async () => { const r = await attachGranolaMeeting(p.id, a.id); setStage(""); setRow(""); setMsg(r.ok ? `Note créée dans Notion et RDV enregistré sur ${a.name}.` : r.error); router.refresh(); }); };
  const skip = (p: Pending) => start(async () => { await skipGranolaMeeting(p.id); router.refresh(); });
  return (
    <div className="flex flex-col gap-4">
      <section className="card">
        <h1 className="text-xl font-semibold text-[var(--navy)]">Granola → Notion → CRM</h1>
        <p className="mb-3 text-[13px] leading-relaxed">Après chaque réunion client enregistrée dans Granola, le CRM lit le résumé (jamais la transcription), reconnaît le <b>compte client</b> d’après les emails des participants, crée une <b>ligne dans la base de notes Notion de ce compte</b> (participants + résumé Granola) et enregistre un <b>RDV</b> sur les contacts présents, lié à la note. Client non reconnu, compte ambigu, page Notion absente ou sans base de notes : la réunion attend ci-dessous, à rattacher. Les réunions internes sont ignorées.</p>
        <div className="kpis">
          <div className="kpi accent"><div className="lab">Connecteur Granola</div><div className="val text-base">{connected ? "Connecté" : "Non connecté"}</div><div className="det">{connected ? `clé de ${meName}` : `${meName} : ajoute ta clé API Granola dans Mon profil`}{others.map((o) => ` · ${o.name} : ${o.connected ? "connecté" : "non connecté"}`).join("")}</div></div>
          <div className="kpi"><div className="lab">Dernière analyse</div><div className="val text-base">{last ? new Date(last).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "jamais"}</div><div className="det">{webhook ? "webhook actif · " : "webhook non configuré · "}sinon toutes les 3 h à l’usage{notion ? "" : " · Notion non configuré"}</div></div>
          <div className="kpi"><div className="lab">Notes créées</div><div className="val">{doneTotal}</div><div className="det">dans Notion et le CRM, tous utilisateurs</div></div>
          <div className="kpi"><div className="lab">À rattacher</div><div className="val">{pending.length}</div><div className="det">traitement manuel ci-dessous</div></div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5"><button type="button" className="btn btn-primary" disabled={busy || !connected} onClick={sync}>{busy && !row ? "Analyse en cours…" : "↻ Synchroniser maintenant"}</button><span className="muted text-xs">{stage || msg}</span></div>
        <div className="muted mt-2 text-xs">Premier passage : les 3 dernières semaines, puis depuis la dernière analyse (moins 2 jours) ; 30 réunions au plus par passage, le reste au suivant. Une réunion dont le résumé n’est pas encore prêt est reprise plus tard. Chacun enregistre sa clé personnelle Granola dans <Link className="link" href="/profil">Mon profil</Link>.</div>
      </section>
      <section className="card">
        <h2 className="font-semibold text-[var(--navy)]">À rattacher <span className="muted text-xs font-normal">{pending.length}</span></h2>
        {pending.length ? <div className="mt-2 overflow-x-auto"><table className="w-full text-[12.5px]"><thead><tr><th>Date</th><th>Réunion</th><th>Compte</th><th></th></tr></thead>
          <tbody>{pending.map((p) => <tr key={p.id}><td className="whitespace-nowrap">{fmtDate(p.date)}</td><td><b>{p.title}</b><div className="muted text-[11.5px]">{p.emails.slice(0, 4).join(", ")}{p.emails.length > 4 ? "…" : ""} · {p.by}</div><div className="text-[11.5px] text-[#B45309]">{p.why}</div></td>
            <td className="min-w-[220px]"><AccountPicker value={pick[p.id]?.id ?? p.accountId} name={pick[p.id]?.name ?? p.accountName} onPick={(id, name) => setPick({ ...pick, [p.id]: { id, name } })} placeholder="Compte…" /></td>
            <td className="whitespace-nowrap"><button type="button" className="btn-sm btn-primary" disabled={busy} onClick={() => attach(p)}>{row === p.id ? "Création…" : "Créer la note"}</button> <button type="button" className="btn-sm" disabled={busy} onClick={() => skip(p)}>Ignorer</button></td></tr>)}</tbody></table></div>
          : <div className="muted mt-1 text-sm">Rien à rattacher.</div>}
        <div className="muted mt-2 text-xs">« Pas de base de notes » : ajoute une base « Notes » dans la page Notion du compte, puis clique « Créer la note ».</div>
      </section>
      <section className="card">
        <h2 className="font-semibold text-[var(--navy)]">Dernières notes créées</h2>
        {done.length ? <div className="mt-2 overflow-x-auto"><table className="w-full text-[12.5px]"><thead><tr><th>Date</th><th>Réunion</th><th>Compte</th><th>Contacts</th><th>Base</th><th></th></tr></thead>
          <tbody>{done.map((d) => <tr key={d.id}><td className="whitespace-nowrap">{fmtDate(d.date)}</td><td>{d.title}</td><td>{d.accountId ? <Link className="link" href={`/comptes/${d.accountId}`}>{d.accountName}</Link> : ""}</td><td>{d.contacts}</td><td className="muted">{d.db}</td><td>{/^https:\/\//.test(d.notionUrl) ? <a className="link" href={d.notionUrl} target="_blank" rel="noopener">Notion ↗</a> : ""}</td></tr>)}</tbody></table></div>
          : <div className="muted mt-1 text-sm">Aucune note encore créée depuis Granola.</div>}
      </section>
    </div>
  );
}
