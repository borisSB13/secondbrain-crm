"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { TaskRowUI, ConnectionRowUI } from "@/lib/outreach/queries";
import { completeTask, completeConnection } from "@/app/actions/outreach";
import { fmtDate, ownerName } from "@/lib/format";

const KIND: Record<string, string> = { voice: "Note vocale LinkedIn", reply: "Répondre manuellement", custom: "Tâche" };
const li = (u: string) => (/^https?:/.test(u) ? u : `https://${u}`);

/**
 * Voice note (Chasse) : contacts des campaigns dont l'invitation LinkedIn est acceptée et dont l'étape prévoit une
 * note vocale (ou une réponse à faire à la main). « Fait » écrit l'historique sur la fiche et fait avancer la campaign.
 */
export default function VoiceList({ owner, me, tasks, done, conns, connsDone }: { owner: string; me: string; tasks: TaskRowUI[]; done: TaskRowUI[]; conns: ConnectionRowUI[]; connsDone: ConnectionRowUI[] }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [tab, setTab] = useState<"todo" | "done">("todo"); const [msg, setMsg] = useState("");
  const act = (t: TaskRowUI, r: "done" | "skip") => start(async () => { const x = await completeTask(t.id, r); setMsg(x.ok ? (r === "done" ? `${t.fn} ${t.ln} · note vocale faite, la campaign avance` : `${t.fn} ${t.ln} · étape passée`) : x.error); setTimeout(() => setMsg(""), 3000); router.refresh(); });
  const actC = (c: ConnectionRowUI, r: "done" | "dismiss") => start(async () => { const x = await completeConnection(c.id, r); setMsg(x.ok ? (r === "done" ? `${c.name || c.fn + " " + c.ln} · note vocale faite` : `${c.name || c.fn + " " + c.ln} retiré de la liste`) : x.error ?? "Erreur"); router.refresh(); });
  const late = tasks.filter((t) => t.late).length + conns.filter((c) => c.late).length; const replied = done.filter((t) => t.kind === "reply").length;
  const rows = tab === "todo" ? tasks : done; const crows = tab === "todo" ? conns : connsDone;
  const mine = owner === me;
  return (
    <>
      <div className="kpis cckpis">
        <div className="kpi accent"><div className="lab">Notes vocales à faire</div><div className="val">{tasks.length + conns.length}</div><div className="det">{late ? `${late} en retard · ` : ""}prévues par les campaigns de {ownerName(owner)}</div></div>
        <div className="kpi"><div className="lab">Faites sur 7 jours</div><div className="val">{done.filter((t) => t.doneAt).length + connsDone.length}</div><div className="det">par {ownerName(owner)}</div></div>
        <div className="kpi"><div className="lab">Réponses à traiter</div><div className="val">{tasks.filter((t) => t.kind === "reply").length}</div><div className="det">{replied} traitée{replied > 1 ? "s" : ""} sur 7 jours</div></div>
        <div className="kpi"><div className="lab">En retard</div><div className="val">{late}</div><div className="det">plus d&apos;un jour après la date prévue</div></div>
      </div>
      <section className="card p-0">
        <div className="flex flex-wrap items-center gap-2 px-4 pt-3.5 pb-2">
          <span className="seg"><button type="button" className={tab === "todo" ? "on" : ""} onClick={() => setTab("todo")}>À faire ({tasks.length + conns.length})</button><button type="button" className={tab === "done" ? "on" : ""} onClick={() => setTab("done")}>Faites ({done.length})</button></span>
          <span className="muted text-sm">Un contact arrive ici quand son invitation LinkedIn est acceptée : par une campaign qui prévoit une note vocale, ou hors campaign (nouvelle connexion captée par Unipile, à retirer si ce n&apos;est pas un prospect). « Fait » écrit l&apos;historique sur la fiche et fait avancer la campaign ; « Passer » saute l&apos;étape.</span>
          {msg && <span className="pill pill-ok">{msg}</span>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead><tr><th className="px-4 py-2.5">Contact</th><th className="px-3 py-2.5">Campaign · étape</th><th className="w-[44%] px-3 py-2.5">Message à dire</th><th className="px-3 py-2.5">{tab === "todo" ? "Prévue" : "Faite"}</th><th className="px-3 py-2.5"></th></tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-2.5"><Link className="font-medium text-[var(--navy)] hover:underline" href={`/contacts/${t.contactId}`}>{t.fn} {t.ln}</Link><div className="muted text-xs">{t.an}</div></td>
                  <td className="px-3 py-2.5"><Link className="muted text-xs hover:underline" href={`/outreach/campaigns/${t.campaignId}`}>{t.campaign}{t.step < 900 ? ` · étape ${t.step + 1}` : ""}</Link><div><span className="pill pill-navy">{KIND[t.kind] ?? t.kind}</span>{t.versionName && <span className="pill ml-1 bg-[#eef1f5] text-[var(--muted)]">{t.versionName}</span>}</div></td>
                  <td className="px-3 py-2.5 text-[13px] whitespace-pre-wrap">{t.text || <span className="muted">(pas de texte : voir la campaign)</span>}</td>
                  <td className="px-3 py-2.5">{tab === "todo" ? (t.late ? <span className="pill pill-red">En retard · {fmtDate(t.dueAt.slice(0, 10))}</span> : <span className="muted">{fmtDate(t.dueAt.slice(0, 10))}</span>) : <span className="muted">{fmtDate(t.doneAt.slice(0, 10))}</span>}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">
                    {t.linkedinUrl && <a className="btn-sm" href={li(t.linkedinUrl)} target="_blank" rel="noreferrer">Ouvrir LinkedIn</a>}
                    {tab === "todo" && <> <button type="button" className="btn-sm border-[var(--green)] bg-[var(--green)] text-white" disabled={pending || owner !== me} title={owner !== me ? `À faire par ${ownerName(owner)}` : ""} onClick={() => act(t, "done")}>Fait</button> <button type="button" className="btn-sm border-0" disabled={pending} onClick={() => act(t, "skip")}>Passer</button></>}
                  </td>
                </tr>
              ))}
              {crows.map((c) => { const who = c.name || `${c.fn} ${c.ln}`.trim() || "Profil LinkedIn"; return (
                <tr key={c.id}>
                  <td className="px-4 py-2.5">{c.contactId ? <Link className="font-medium text-[var(--navy)] hover:underline" href={`/contacts/${c.contactId}`}>{c.fn} {c.ln}</Link> : <span className="font-medium text-[var(--navy)]">{who}</span>}<div className="muted text-xs">{c.contactId ? c.an : c.headline || "Pas dans le CRM"}</div></td>
                  <td className="px-3 py-2.5"><span className="pill bg-[#eef1f5] text-[var(--muted)]">Hors campaign</span><div className="muted mt-1 text-xs">invitation acceptée le {fmtDate(c.acceptedAt.slice(0, 10))}</div></td>
                  <td className="px-3 py-2.5 text-[13px]"><span className="muted">Nouvelle connexion LinkedIn de {ownerName(c.owner)} : pense à lui envoyer une note vocale.</span></td>
                  <td className="px-3 py-2.5">{tab === "todo" ? (c.late ? <span className="pill pill-red">Depuis {fmtDate(c.acceptedAt.slice(0, 10))}</span> : <span className="muted">{fmtDate(c.acceptedAt.slice(0, 10))}</span>) : <span className="muted">{fmtDate(c.doneAt.slice(0, 10))}</span>}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">
                    {c.linkedinUrl && <a className="btn-sm" href={li(c.linkedinUrl)} target="_blank" rel="noreferrer">Ouvrir LinkedIn</a>}
                    {tab === "todo" && <> <button type="button" className="btn-sm border-[var(--green)] bg-[var(--green)] text-white" disabled={pending || !mine} title={!mine ? `À faire par ${ownerName(owner)}` : ""} onClick={() => actC(c, "done")}>Fait</button> <button type="button" className="btn-sm" disabled={pending || !mine} title="Retirer de la liste (pas un prospect)" onClick={() => actC(c, "dismiss")}>Retirer</button></>}
                  </td>
                </tr>
              ); })}
              {!rows.length && !crows.length && <tr><td colSpan={5} className="muted px-4 py-6 text-center">{tab === "todo" ? "Aucune note vocale à faire. Elles apparaissent quand une invitation LinkedIn envoyée par une campaign est acceptée." : "Rien sur les 7 derniers jours."}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
