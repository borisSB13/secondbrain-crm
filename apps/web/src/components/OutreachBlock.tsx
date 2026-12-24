"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import type { ProspectMessages } from "@/lib/outreach/queries";
import { setOverride, resetOverride, shiftProspect, removeProspect, setDoNotContact, markReplied } from "@/app/actions/outreach";
import { MessageBox } from "@/app/outreach/StepsEditor";
import { fmtDate, ownerName } from "@/lib/format";

const STATE: Record<string, [string, string]> = { active: ["En cours", "pill-navy"], task: ["Tâche en cours", "pill-warn"], paused: ["En pause", "pill-warn"], replied: ["A répondu", "pill-ok"], done: ["Terminé", ""], stopped: ["Arrêté", ""], removed: ["Retiré", ""] };

/**
 * Bloc Outreach du panneau contact : campaign en cours (état, prochaine étape, décalage, retrait, ne plus contacter)
 * et messages de ce prospect : étapes passées figées, étapes à venir modifiables pour lui seul.
 */
export default function OutreachBlock({ contactId, items, doNotContact, me, onChange, flash }: { contactId: string; items: ProspectMessages[]; doNotContact: boolean; me: string; onChange: () => void; flash: (t: string) => void }) {
  const [pending, start] = useTransition(); const [open, setOpen] = useState<string | null>(null); const [shift, setShift] = useState(0);
  const [edit, setEdit] = useState<{ pid: string; idx: number; subject: string; body: string } | null>(null);
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, ok?: string) => start(async () => { const r = await fn(); if (!r.ok) { flash(r.error ?? "Erreur"); return; } if (ok) flash(ok); onChange(); });
  const active = items.filter((p) => ["active", "task", "paused"].includes(p.state)); const past = items.filter((p) => !["active", "task", "paused"].includes(p.state));
  if (!items.length && !doNotContact) return (
    <div className="mt-2 flex items-center gap-2 text-xs">
      <button type="button" className="btn-sm" disabled={pending} onClick={() => { if (confirm("Marquer ce contact « ne plus contacter » ? Il sortira de toute campaign Outreach.")) act(() => setDoNotContact(contactId, true), "Ne plus contacter"); }}>Ne plus contacter</button>
      <span className="muted">Pas dans une campaign Outreach · ajout depuis une campaign (bouton « Ajouter un contact »)</span>
    </div>
  );
  return (
    <div className="mt-3 flex flex-col gap-2">
      {doNotContact && <div className="flex items-center gap-2 rounded-lg bg-[var(--red-soft)] px-3 py-2 text-sm text-[var(--red)]"><b>Ne plus contacter</b><span className="flex-1" /><button type="button" className="btn-sm" disabled={pending} onClick={() => act(() => setDoNotContact(contactId, false), "Contact à nouveau joignable")}>Annuler</button></div>}
      {active.map((p) => { const [sl, scls] = STATE[p.state] ?? [p.state, ""]; const isOpen = open === p.prospectId; return (
        <div key={p.prospectId} className="oblock">
          <div className="flex flex-wrap items-center gap-2 text-sm"><span className="pill pill-ok">Outreach</span><Link className="font-semibold text-[var(--navy)] hover:underline" href={`/outreach/campaigns/${p.campaignId}`}>{p.campaignName}</Link><span className="muted text-xs">envoyé depuis {ownerName(p.sender) || p.sender} · propriétaire {ownerName(p.owner)}</span><span className="flex-1" /><button type="button" className="btn-sm" onClick={() => setOpen(isOpen ? null : p.prospectId)}>{isOpen ? "Masquer les messages" : "Voir / modifier les messages"}</button></div>
          <div className="mt-1.5 grid grid-cols-[130px_1fr] gap-x-3 gap-y-1 text-[13px]">
            <span className="muted">État</span><span><span className={`pill ${scls}`}>{sl}</span> · étape {Math.min(p.step + 1, p.steps.length)} / {p.steps.length}{p.shift ? ` · décalé de ${p.shift} j` : ""}</span>
            <span className="muted">Prochaine étape</span><span>{p.nextLabel || "—"}{p.nextAt && <span className="muted"> · le {fmtDate(p.nextAt)}</span>}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <span className="muted">Décaler ses prochaines étapes de</span><input type="number" className="input w-16" value={shift} onChange={(e) => setShift(Number(e.target.value) || 0)} aria-label="Décalage en jours" /><span className="muted">jour(s)</span><button type="button" className="btn-sm" disabled={pending || !shift} onClick={() => act(() => shiftProspect(p.prospectId, shift).then((r) => { setShift(0); return r; }), "Étapes décalées")}>Appliquer</button>
            <span className="flex-1" />
            <button type="button" className="btn-sm" disabled={pending} onClick={() => { const ch = confirm("Le prospect a répondu par email ? (OK = email, Annuler = LinkedIn)") ? "email" : "linkedin"; act(() => markReplied(p.prospectId, ch), "Réponse enregistrée : campaign arrêtée"); }} title="Réponse constatée à la main">A répondu</button>
            <button type="button" className="btn-sm" disabled={pending} onClick={() => { if (confirm("Retirer ce contact de la campaign ?")) act(() => removeProspect(p.prospectId), "Retiré de la campaign"); }}>Retirer</button>
            {!doNotContact && <button type="button" className="btn-sm border-[var(--red)] text-[var(--red)]" disabled={pending} onClick={() => { if (confirm("Ne plus contacter : arrêt de toutes ses campaigns et champ coché sur la fiche. Confirmer ?")) act(() => setDoNotContact(contactId, true), "Ne plus contacter"); }}>Ne plus contacter</button>}
          </div>
          {isOpen && (
            <div className="mt-3 flex flex-col gap-2">
              <div className="muted text-xs">Les étapes passées sont figées. Les étapes à venir se modifient ici, pour ce prospect seulement : la campaign et les autres prospects ne changent pas. Un envoi déjà pris en charge par le moteur ne change plus.</div>
              {p.steps.map((s) => { const editing = edit && edit.pid === p.prospectId && edit.idx === s.idx; const isTask = !!s.task || /Cold call|Note vocale|Répondre/.test(s.label); return (
                <div key={s.idx} className={`ostep ${s.past ? "locked" : s.label.startsWith("Email") ? "gr" : "bl"}`} style={{ marginTop: 0, padding: "8px 12px" }}>
                  <div className="flex flex-wrap items-center gap-2 text-[13px]"><b>{s.idx + 1}. {s.label}</b><span className="muted">{s.day} · {fmtDate(s.due)}</span>{s.versionName && <span className="pill bg-[#eef1f5] text-[var(--muted)]">{s.versionName}</span>}{s.branch && <span className="pill pill-navy">{s.branch === "yes" ? "connecté" : "non connecté"}</span>}{s.overridden && <span className="pill pill-navy">personnalisé</span>}{s.sent && <span className={`pill ${s.sent.status === "sent" ? "pill-ok" : "pill-red"}`}>{s.sent.status === "sent" ? `parti le ${fmtDate(s.sent.at.slice(0, 10))}${s.sent.dryRun ? " · essai" : ""}` : s.sent.status}</span>}{s.task && <span className="pill pill-warn">{s.task.done ? "tâche faite" : "tâche en cours"}</span>}<span className="flex-1" />
                    {!s.past && !isTask && !editing && <button type="button" className="btn-sm" onClick={() => setEdit({ pid: p.prospectId, idx: s.idx, subject: s.subject, body: s.body })}>Modifier pour ce prospect</button>}
                    {!s.past && s.overridden && !editing && <button type="button" className="btn-sm" disabled={pending} onClick={() => act(() => resetOverride(p.prospectId, s.idx), "Texte de la campaign rétabli")}>Revenir au texte de la campaign</button>}
                  </div>
                  {editing ? (
                    <div className="mt-2">{s.subject !== undefined && s.label.startsWith("Email") && !s.label.includes("fil") && <><div className="label">Objet</div><input className="input mb-2" value={edit!.subject} onChange={(e) => setEdit({ ...edit!, subject: e.target.value })} /></>}
                      <MessageBox value={edit!.body} onChange={(v) => setEdit({ ...edit!, body: v })} rows={7} />
                      <div className="mt-2 flex justify-end gap-2"><button type="button" className="btn" onClick={() => setEdit(null)}>Annuler</button><button type="button" className="btn-primary" disabled={pending} onClick={() => act(() => setOverride({ prospectId: edit!.pid, step: edit!.idx, subject: edit!.subject, body: edit!.body }).then((r) => { if (r.ok) setEdit(null); return r; }), "Message enregistré pour ce prospect")}>Enregistrer pour ce prospect</button></div></div>
                  ) : (
                    (s.subject || s.body) && <div className="mt-1 whitespace-pre-wrap text-[12.5px] text-[var(--ink)]">{s.subject && <b className="block">{s.subject}</b>}{s.body.length > 320 && !isOpen ? s.body.slice(0, 320) + "…" : s.body}</div>
                  )}
                </div>
              ); })}
            </div>
          )}
        </div>
      ); })}
      {past.length > 0 && <details className="text-xs"><summary className="muted cursor-pointer">{past.length} campaign{past.length > 1 ? "s" : ""} passée{past.length > 1 ? "s" : ""}</summary><ul className="mt-1 flex flex-col gap-0.5">{past.map((p) => { const [sl] = STATE[p.state] ?? [p.state]; return <li key={p.prospectId}><Link className="text-[var(--navy)] hover:underline" href={`/outreach/campaigns/${p.campaignId}`}>{p.campaignName}</Link> · {sl}{p.stopReason ? ` · ${p.stopReason}` : ""}</li>; })}</ul></details>}
      <span className="hidden">{me}</span>
    </div>
  );
}
