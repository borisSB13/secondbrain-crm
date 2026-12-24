"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { TemplateDetail } from "@/lib/outreach/queries";
import { saveTemplate, duplicateTemplate } from "@/app/actions/outreach";
import StepsEditor from "../../StepsEditor";
import type { OutreachRules } from "@sbcrm/core";

/** Éditeur de template : nom, profils cibles, objectif, ancrage sur un évènement, règles d'arrêt, étapes. */
export default function TemplateEditor({ template }: { template: TemplateDetail }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [t, setT] = useState(template); const [msg, setMsg] = useState(""); const [dirty, setDirty] = useState(false);
  const set = (patch: Partial<TemplateDetail>) => { setT((x) => ({ ...x, ...patch })); setDirty(true); };
  const rules: OutreachRules = t.rules ?? {};
  const save = () => start(async () => { const r = await saveTemplate(t); if (!r.ok) { setMsg(r.error); return; } setMsg("Enregistré"); setDirty(false); if (!t.id && r.id) router.replace(`/outreach/templates/${r.id}`); else router.refresh(); setTimeout(() => setMsg(""), 2000); });
  return (
    <section className="card">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/outreach" className="muted text-sm hover:underline">← Templates</Link>
        <h2 className="text-xl font-bold text-[var(--navy)]">{t.name || "Template"}</h2><span className="pill pill-navy">Template</span>
        <span className="flex-1" />
        {msg && <span className={`text-sm ${msg === "Enregistré" ? "text-[var(--green-dark)]" : "text-[var(--red)]"}`}>{msg}</span>}
        {t.id && <button type="button" className="btn-sm" disabled={pending} onClick={() => start(async () => { const r = await duplicateTemplate(t.id); if (r.ok && r.id) router.push(`/outreach/templates/${r.id}`); })}>Dupliquer</button>}
        {t.id && <Link href={`/outreach/campaigns/new?template=${t.id}`} className="btn-sm border-[var(--green)] bg-[var(--green)] text-white">Créer une campaign</Link>}
        <button type="button" className="btn-primary" disabled={pending || !dirty} onClick={save}>Enregistrer</button>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-[1fr_1.4fr]">
        <div><label className="label">Nom</label><input className="input" aria-label="Nom" value={t.name} onChange={(e) => set({ name: e.target.value })} /></div>
        <div><label className="label">Profils cibles</label><input className="input" aria-label="Profils cibles" value={t.targets} onChange={(e) => set({ targets: e.target.value })} placeholder="VP Sales, Commercial Director, BU Head…" /></div>
      </div>
      <div className="mt-3"><label className="label">Objectif</label><textarea className="input" aria-label="Objectif" rows={2} value={t.purpose} onChange={(e) => set({ purpose: e.target.value })} /></div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className="toggle"><input type="checkbox" className="accent-[var(--green)]" checked={!!t.anchor} onChange={(e) => set({ anchor: e.target.checked ? { date: t.anchor?.date ?? new Date().toISOString().slice(0, 10), label: t.anchor?.label ?? "" } : null })} /> <b>Calée sur la date d&apos;un évènement</b> (jours comptés avant / après)</label>
        {t.anchor ? <><input type="date" className="input w-auto" value={t.anchor.date} onChange={(e) => set({ anchor: { ...t.anchor!, date: e.target.value } })} /><input className="input w-48" value={t.anchor.label} placeholder="Libellé (Webinar…)" onChange={(e) => set({ anchor: { ...t.anchor!, label: e.target.value } })} /></> : <span className="muted text-sm">Sinon, J+0 = date d&apos;entrée dans la campaign.</span>}
      </div>
      <details className="mt-3"><summary className="cursor-pointer text-sm font-semibold text-[var(--navy)]">Règles d&apos;arrêt du template</summary>
        <div className="mt-2 grid gap-3 text-sm md:grid-cols-3">
          <label>Quand le prospect répond<select className="input mt-1" value={rules.reply?.task ?? "voice"} onChange={(e) => set({ rules: { ...rules, reply: { task: e.target.value as "voice" | "reply" | "none" } } })}><option value="voice">Arrêt + tâche note vocale</option><option value="reply">Arrêt + tâche « répondre manuellement »</option><option value="none">Arrêt, sans tâche</option></select></label>
          <label>Absence du bureau<div className="mt-1 flex items-center gap-2"><input type="checkbox" className="accent-[var(--green)]" checked={rules.ooo?.on !== false} onChange={(e) => set({ rules: { ...rules, ooo: { on: e.target.checked, days: rules.ooo?.days ?? 7 } } })} /> pause <input type="number" className="input w-16" value={rules.ooo?.days ?? 7} onChange={(e) => set({ rules: { ...rules, ooo: { on: rules.ooo?.on !== false, days: Number(e.target.value) || 7 } } })} /> j par défaut</div></label>
          <label>Email invalide (rebond)<select className="input mt-1" value={rules.bounce ?? "linkedin"} onChange={(e) => set({ rules: { ...rules, bounce: e.target.value as "linkedin" | "stop" } })}><option value="linkedin">Emails sautés, LinkedIn continue</option><option value="stop">Arrêt</option></select></label>
        </div>
        <p className="muted mt-2 text-xs">RDV pris, compte en Pipe ou Customer, « ne plus contacter » : arrêt immédiat, toujours.</p>
      </details>
      <div className="mt-4"><StepsEditor steps={t.steps} onChange={(steps) => set({ steps })} anchored={!!t.anchor} /></div>
      <div className="mt-4 flex justify-end gap-2"><button type="button" className="btn-primary" disabled={pending || !dirty} onClick={save}>Enregistrer le template</button></div>
    </section>
  );
}
