"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { SendRowUI, TaskRowUI } from "@/lib/outreach/queries";
import { CHANNEL_LABELS, type OutreachChannel, type OutreachSettings } from "@sbcrm/core";
import { completeTask, runOutreachTick } from "@/app/actions/outreach";
import { openContact } from "@/components/openContact";
import { fmtDate, ownerName } from "@/lib/format";

const hm = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const STATUS: Record<string, [string, string]> = { queued: ["À venir", "bg-[#eef1f5] text-[var(--muted)]"], locked: ["Pris en charge par le moteur", "pill-warn"], sent: ["Parti", "pill-ok"], failed: ["Échec", "pill-red"], canceled: ["Annulé", "pill-red"], skipped: ["Sauté", ""] };

/** Envois planifiés du jour (fenêtre, écart, plafonds consommés), liste horaire, actions manuelles du jour. */
export default function SendsDay({ day, sends, caps, settings, tasks, me }: { day: string; sends: SendRowUI[]; caps: { code: string; channel: string; used: number; cap: number; ramp: boolean }[]; settings: OutreachSettings; tasks: TaskRowUI[]; me: string }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [msg, setMsg] = useState("");
  const shift = (n: number) => { const d = new Date(day + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); router.push(`/outreach/envois?jour=${d.toISOString().slice(0, 10)}`); };
  const done = (t: TaskRowUI, r: "done" | "skip") => start(async () => { const x = await completeTask(t.id, r); setMsg(x.ok ? (r === "done" ? `${t.fn} ${t.ln} · fait, la campaign avance` : "Étape passée") : x.error); router.refresh(); });
  const tick = () => start(async () => { const r = await runOutreachTick(); setMsg(r.ok && r.result ? `Passage du moteur : ${r.result.advanced} prospect${r.result.advanced > 1 ? "s" : ""} avancé${r.result.advanced > 1 ? "s" : ""}, ${r.result.sent} envoi${r.result.sent > 1 ? "s" : ""}${r.result.errors.length ? ` · ${r.result.errors.length} erreur(s)` : ""}` : "Erreur"); router.refresh(); });
  const sent = sends.filter((s) => s.status === "sent").length, todo = sends.filter((s) => s.status === "queued" || s.status === "locked").length;
  return (
    <>
      <section className="card">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold text-[var(--navy)]">Envois planifiés</h2>
          <span className="seg"><button type="button" onClick={() => shift(-1)}>‹</button><button type="button" className="on">{day === new Date().toISOString().slice(0, 10) ? "Aujourd'hui" : fmtDate(day)}</button><button type="button" onClick={() => shift(1)}>›</button></span>
          <span className="muted text-sm">Heures tirées au hasard dans la fenêtre d&apos;envoi. Un message reste modifiable pour son prospect jusqu&apos;à son départ.</span>
          <span className="flex-1" />
          {msg && <span className="text-sm text-[var(--green-dark)]">{msg}</span>}
          <button type="button" className="btn-sm" disabled={pending} onClick={tick} title="Le moteur passe chaque minute ; ce bouton force un passage">Lancer un passage</button>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-4">
          <div className="obox"><div className="muted text-xs">Fenêtre</div><div className="text-lg font-bold text-[var(--navy)]">{settings.window.from} – {settings.window.to}</div><div className="muted text-xs">heure du prospect · {settings.window.days.length === 5 ? "lun. – ven." : `${settings.window.days.length} jours`}</div></div>
          <div className="obox"><div className="muted text-xs">Écart entre envois</div><div className="text-lg font-bold text-[var(--navy)]">{settings.gapMin} à {settings.gapMax} min</div><div className="muted text-xs">tiré au hasard · {sent} parti{sent > 1 ? "s" : ""} · {todo} à venir</div></div>
          {caps.filter((c) => c.channel !== "limsg").slice(0, 4).map((c) => <div key={`${c.code}${c.channel}`} className="obox"><div className="muted text-xs">{CHANNEL_LABELS[c.channel as OutreachChannel]}s · {ownerName(c.code) || c.code}</div><div className="text-lg font-bold text-[var(--navy)]">{c.used} / {c.cap}</div><div className="oprog mt-1"><i style={{ width: `${Math.min(100, (c.used / Math.max(1, c.cap)) * 100)}%` }} /></div>{c.ramp && <div className="muted text-xs">montée en charge</div>}</div>)}
        </div>
        {settings.dryRun && <p className="mt-3 rounded-lg bg-[var(--amber-soft)] px-3 py-2 text-sm text-[#7d5410]"><b>Mode essai</b> : les envois sont simulés (historique écrit sur la fiche, rien ne part). À désactiver dans Règles quand Paul a validé.</p>}
        <div className="mt-3 overflow-x-auto rounded-[10px] border border-[var(--line)]">
          <table className="w-full border-collapse text-sm">
            <thead><tr><th className="px-3 py-2.5">Heure</th><th className="px-3 py-2.5">Prospect</th><th className="px-3 py-2.5">Campaign</th><th className="px-3 py-2.5">Action</th><th className="px-3 py-2.5">Statut</th><th className="px-3 py-2.5">Envoyé par</th><th className="px-3 py-2.5"></th></tr></thead>
            <tbody>
              {sends.map((s) => { const [l, cls] = STATUS[s.status] ?? [s.status, ""]; return (
                <tr key={s.id}>
                  <td className="whitespace-nowrap px-3 py-2 font-semibold">{hm(s.at)}{s.at.slice(0, 10) !== day && <div className="muted text-xs">{fmtDate(s.at.slice(0, 10))}</div>}</td>
                  <td className="px-3 py-2"><a href={`/contacts/${s.contactId}`} className="font-semibold text-[var(--navy)] hover:underline">{s.fn} {s.ln}</a><div className="muted text-xs">{s.an}</div></td>
                  <td className="muted max-w-[260px] truncate px-3 py-2"><Link href={`/outreach/campaigns/${s.campaignId}`} className="hover:underline">{s.campaign}</Link></td>
                  <td className="px-3 py-2">{CHANNEL_LABELS[s.channel as OutreachChannel]} · étape {s.step + 1}{s.subject ? <div className="muted max-w-[320px] truncate text-xs" title={s.subject}>{s.subject}</div> : null}{s.personalized && <span className="pill pill-navy ml-1">personnalisé</span>}</td>
                  <td className="px-3 py-2"><span className={`pill ${cls}`}>{l}{s.dryRun && s.status === "sent" ? " · essai" : ""}</span>{s.error && <div className="muted max-w-[260px] truncate text-xs" title={s.error}>{s.error}</div>}</td>
                  <td className="px-3 py-2">{ownerName(s.sender) || s.sender}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">{s.status === "queued" && <button type="button" className="btn-sm" onClick={() => openContact(s.contactId)}>Voir / modifier</button>}</td>
                </tr>
              ); })}
              {!sends.length && <tr><td colSpan={7} className="muted px-3 py-5 text-center">Aucun envoi prévu ce jour.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <section className="card">
        <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold text-[var(--navy)]">Actions manuelles du jour</h2><span className="muted text-sm">Notes vocales LinkedIn et réponses à traiter. Les cold calls ne sont pas ici : ils sont dans la liste Chasse. « Fait » écrit l&apos;historique sur la fiche et fait avancer la campaign.</span></div>
        <div className="mt-3 overflow-x-auto rounded-[10px] border border-[var(--line)]">
          <table className="w-full border-collapse text-sm">
            <thead><tr><th className="px-3 py-2.5">Prospect</th><th className="px-3 py-2.5">Campaign</th><th className="px-3 py-2.5">Action</th><th className="px-3 py-2.5">Prévue</th><th className="px-3 py-2.5">Par</th><th className="px-3 py-2.5"></th></tr></thead>
            <tbody>
              {tasks.map((t) => (
                <tr key={t.id}>
                  <td className="px-3 py-2"><a href={`/contacts/${t.contactId}`} className="font-semibold text-[var(--navy)] hover:underline">{t.fn} {t.ln}</a><div className="muted text-xs">{t.an}</div></td>
                  <td className="muted max-w-[240px] truncate px-3 py-2">{t.campaign}{t.step < 900 ? ` · étape ${t.step + 1}` : ""}</td>
                  <td className="px-3 py-2">{t.kind === "voice" ? "Note vocale LinkedIn" : t.kind === "reply" ? "Répondre manuellement" : "Tâche"}{t.versionName && <span className="pill ml-1 bg-[#eef1f5] text-[var(--muted)]">{t.versionName}</span>}{t.text && <div className="muted max-w-[420px] truncate text-xs" title={t.text}>{t.text}</div>}</td>
                  <td className="px-3 py-2">{t.late ? <span className="pill pill-red">En retard · {fmtDate(t.dueAt.slice(0, 10))}</span> : <span className="muted">{fmtDate(t.dueAt.slice(0, 10))}</span>}</td>
                  <td className="px-3 py-2">{ownerName(t.owner)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">{t.linkedinUrl && <a className="btn-sm" href={/^https?:/.test(t.linkedinUrl) ? t.linkedinUrl : `https://${t.linkedinUrl}`} target="_blank" rel="noreferrer">Ouvrir LinkedIn</a>} <button type="button" className="btn-sm border-[var(--green)] bg-[var(--green)] text-white" disabled={pending || t.owner !== me} title={t.owner !== me ? `À faire par ${ownerName(t.owner)}` : ""} onClick={() => done(t, "done")}>Fait</button> <button type="button" className="btn-sm border-0" disabled={pending} onClick={() => done(t, "skip")}>Passer</button></td>
                </tr>
              ))}
              {!tasks.length && <tr><td colSpan={6} className="muted px-3 py-5 text-center">Rien à faire à la main aujourd&apos;hui.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
