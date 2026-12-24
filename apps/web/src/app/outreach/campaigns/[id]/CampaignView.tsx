"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { CampaignDetail, ProspectRowUI } from "@/lib/outreach/queries";
import { saveCampaign, launchCampaign, setCampaignStatus, deleteCampaign, removeProspect, addProspects } from "@/app/actions/outreach";
import StepsEditor from "../../StepsEditor";
import { STATUS_LABEL } from "../CampaignsList";
import { fmtDate, ownerName } from "@/lib/format";
import { openContact } from "@/components/openContact";
import ContactPicker from "@/components/ContactPicker";
import type { OutreachStep } from "@sbcrm/core";

type Tab = "suivi" | "prospects" | "etapes" | "historique";
const STATE: Record<string, [string, string]> = { active: ["En cours", "pill-navy"], task: ["Tâche en cours", "pill-warn"], paused: ["En pause", "pill-warn"], replied: ["A répondu", "pill-ok"], done: ["Terminé", ""], stopped: ["Arrêté", ""], removed: ["Retiré", ""] };
const STEP_COLORS = ["#3b7dd8", "var(--purple)", "var(--green)", "var(--amber)"];

/** Suivi d'une campaign : avancement par étape, répartition des prospects, liste des prospects, étapes (ajustement / étapes à venir), historique. */
export default function CampaignView({ campaign: c, me, initialTab, justCreated }: { campaign: CampaignDetail; me: string; initialTab: Tab; justCreated: boolean }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [tab, setTab] = useState<Tab>(initialTab); const [msg, setMsg] = useState(justCreated ? `${c.counts.n} prospects du CRM. Ajuste les étapes puis lance la campaign.` : ""); const [isErr, setIsErr] = useState(false);
  const [steps, setSteps] = useState<OutreachStep[]>(c.steps); const [dirty, setDirty] = useState(false); const [also, setAlso] = useState(false);
  const [filter, setFilter] = useState<"all" | "today" | "replied" | "perso">("all"); const [q, setQ] = useState("");
  const [l, cls] = STATUS_LABEL[c.status] ?? [c.status, ""];
  const flash = (t: string, err = false) => { setMsg(t); setIsErr(err); setTimeout(() => { setMsg(""); setIsErr(false); }, err ? 8000 : 3000); };
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, ok?: string) => start(async () => { const r = await fn(); if (!r.ok) { flash(r.error ?? "Erreur", true); return; } if (ok) flash(ok); router.refresh(); });
  const saveSteps = () => act(() => saveCampaign({ id: c.id, steps, alsoTemplate: also }).then((r) => { if (r.ok) setDirty(false); return r; }), "Étapes enregistrées");
  const launch = () => {
    if (!confirm(`Lancer la campaign « ${c.name} » pour ${c.counts.n} prospect${c.counts.n > 1 ? "s" : ""}${c.dryRun ? " en mode essai (aucun envoi réel)" : " : les envois partiront réellement"} ?`)) return;
    act(async () => {
      if (dirty) { const s = await saveCampaign({ id: c.id, steps, alsoTemplate: also }); if (!s.ok) return s; setDirty(false); } // les étapes modifiées sont enregistrées avec le lancement
      const r = await launchCampaign(c.id);
      if (r.ok && r.status === "scheduled") flash(`Campaign programmée pour le ${fmtDate(c.startDate)} : elle démarre ce jour-là (« Lancer maintenant » pour ne pas attendre)`);
      return r;
    }, "Campaign lancée");
  };
  const today = new Date().toISOString().slice(0, 10);
  const prospects = c.prospects.filter((p) => (filter === "all" || (filter === "today" ? p.nextAt.slice(0, 10) <= today && ["active", "task"].includes(p.state) : filter === "replied" ? p.state === "replied" : p.personalized)) && (!q || `${p.fn} ${p.ln} ${p.an}`.toLowerCase().includes(q.toLowerCase())));
  const dist = [...c.stats.map((s) => ({ label: s.label, n: c.prospects.filter((p) => p.step === s.idx && ["active", "task", "paused"].includes(p.state)).length, color: STEP_COLORS[s.idx % STEP_COLORS.length] })), { label: "Ont répondu", n: c.counts.replied, color: "var(--green)" }, { label: "Terminés", n: c.counts.done + c.counts.stopped, color: "#9aa6b8" }];
  const running = c.status === "running" || c.status === "paused";
  return (
    <section className="card">
      <div className="flex flex-wrap items-center gap-3"><Link href="/outreach/campaigns" className="muted text-sm hover:underline">← Campaigns</Link><h2 className="text-xl font-bold text-[var(--navy)]">{c.name}</h2></div>
      <div className="muted mt-1 text-sm">Template « {c.templateName} » · {c.sourceLabel} · créée le {fmtDate(c.createdAt)} · envoyée depuis <b className="text-[var(--ink)]">{c.senderLabel}</b>{c.anchor && <> · calée sur {c.anchor.label || "l'évènement"} du {fmtDate(c.anchor.date)}</>}</div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className={`pill ${cls || "bg-[#eef1f5] text-[var(--muted)]"}`}>{l}{c.status === "scheduled" ? ` · ${fmtDate(c.startDate)}` : ""}</span>
        {c.dryRun ? <span className="pill pill-warn" title="Les envois sont simulés : rien ne part">mode essai</span> : <span className="pill pill-red">envois réels</span>}
        {c.status === "draft" && <><button type="button" className="btn-primary" disabled={pending} onClick={launch}>▶ Lancer la campaign{c.dryRun ? " · mode essai" : ""}</button><button type="button" className="btn-sm" disabled={pending} onClick={() => act(() => saveCampaign({ id: c.id, dryRun: !c.dryRun }))}>{c.dryRun ? "Passer en envois réels" : "Repasser en mode essai"}</button><button type="button" className="btn-sm" disabled={pending} onClick={() => { if (confirm("Supprimer ce brouillon ?")) act(() => deleteCampaign(c.id).then((r) => { if (r.ok) router.push("/outreach/campaigns"); return r; })); }}>Supprimer</button></>}
        {c.status === "running" && <button type="button" className="btn-sm" disabled={pending} onClick={() => act(() => setCampaignStatus(c.id, "paused"), "Mise en pause")}>Mettre en pause</button>}
        {(c.status === "paused" || c.status === "scheduled") && <button type="button" className="btn-sm" disabled={pending} onClick={() => act(() => setCampaignStatus(c.id, "running"), "Reprise")}>{c.status === "scheduled" ? "Lancer maintenant" : "Reprendre"}</button>}
        {["running", "paused", "scheduled"].includes(c.status) && <button type="button" className="btn-sm" disabled={pending} onClick={() => { if (confirm("Arrêter la campaign pour tous ses prospects ?")) act(() => setCampaignStatus(c.id, "done"), "Arrêtée"); }}>Arrêter</button>}
        <span className="flex-1" />
        <span className="seg">{([["suivi", "Suivi"], ["prospects", `Prospects (${c.counts.n})`], ["etapes", c.status === "draft" ? "Ajuster les étapes" : "Étapes"], ["historique", `Historique (${c.changeLog.length})`]] as [Tab, string][]).map(([v, t]) => <button key={v} type="button" className={tab === v ? "on" : ""} onClick={() => setTab(v)}>{t}</button>)}</span>
      </div>
      {msg && <p className={`mt-2 text-sm ${isErr ? "text-[var(--red)]" : "text-[var(--green-dark)]"}`}>{msg}</p>}

      {tab === "suivi" && (
        <>
          <div className="obox mt-4">
            <div className="flex flex-wrap items-center gap-2"><b>Avancement des envois</b><span className="flex-1" /><span className="muted text-sm">{c.counts.n} prospects · {c.counts.replied} réponse{c.counts.replied > 1 ? "s" : ""} · {c.counts.done + c.counts.stopped} terminé{c.counts.done + c.counts.stopped > 1 ? "s" : ""}{c.estimatedEnd ? ` · fin estimée ${fmtDate(c.estimatedEnd)}` : ""}</span></div>
            {c.stats.map((s) => { const tot = Math.max(1, c.counts.n); return (
              <div key={s.idx} className="mt-2 flex items-center gap-3 text-sm"><span className="w-[280px] truncate font-semibold">{s.idx + 1}. {s.label} <span className="muted font-normal">{s.day}</span></span><div className="oprog flex flex-1"><i style={{ width: `${(s.done / tot) * 100}%` }} /><i className="q" style={{ width: `${(s.queued / tot) * 100}%` }} /></div><span className="muted w-[260px] text-right text-xs">{s.done} fait{s.done > 1 ? "s" : ""}{s.queued ? <> · <b className="text-[#7d5410]">{s.queued} en file</b></> : null} · {s.todo} à venir{s.skipped ? ` · ${s.skipped} sauté${s.skipped > 1 ? "s" : ""}` : ""}</span></div>
            ); })}
          </div>
          <h3 className="mt-4 text-[15px] font-semibold text-[var(--navy)]">Où en sont les prospects</h3>
          <div className="mt-2 flex gap-2.5 overflow-x-auto">{dist.map((d, i) => <div key={i} className="ostepcard min-w-[120px] flex-1"><div className="muted min-h-8 text-xs">{d.label}</div><div className="n">{d.n}</div><div className="bar" style={{ background: d.color, opacity: d.n ? 1 : 0.35 }} /></div>)}</div>
        </>
      )}

      {(tab === "suivi" || tab === "prospects") && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <h3 className="text-[15px] font-semibold text-[var(--navy)]">Prospects · {c.counts.n}</h3>
            <input className="input w-64" placeholder="Chercher un prospect ou un compte…" value={q} onChange={(e) => setQ(e.target.value)} />
            <span className="seg">{([["all", "Tous"], ["today", "En file aujourd'hui"], ["replied", "Ont répondu"], ["perso", "Personnalisés"]] as const).map(([v, t]) => <button key={v} type="button" className={filter === v ? "on" : ""} onClick={() => setFilter(v)}>{t}</button>)}</span>
            <span className="flex-1" />
            {c.status !== "done" && <ContactPicker onPick={(v) => act(() => addProspects(c.id, [v]).then((r) => { if (r.ok && r.skipped?.length) flash(`Non ajouté : ${r.skipped.join(" · ")}`); return r; }), "Prospect ajouté")} exclude={new Set(c.prospects.map((p) => p.contactId))} placeholder="Ajouter un contact…" ariaLabel="Ajouter un prospect" className="w-64" />}
          </div>
          <div className="mt-2 overflow-x-auto rounded-[10px] border border-[var(--line)]">
            <table className="w-full border-collapse text-sm">
              <thead><tr><th className="px-3 py-2.5">Prospect</th><th className="px-3 py-2.5">Parcours</th><th className="px-3 py-2.5">Étape</th><th className="px-3 py-2.5">Prochaine étape</th><th className="px-3 py-2.5">Message</th><th className="px-3 py-2.5"></th></tr></thead>
              <tbody>
                {prospects.map((p: ProspectRowUI) => { const [sl, scls] = STATE[p.state] ?? [p.state, ""]; return (
                  <tr key={p.id}>
                    <td className="px-3 py-2"><a href={`/contacts/${p.contactId}`} className="font-semibold text-[var(--navy)] hover:underline">{p.fn} {p.ln}</a>{p.manual && <span className="pill pill-ok ml-1">ajouté à la main</span>}<div className="muted text-xs">{p.an}{p.ti ? ` · ${p.ti}` : ""}</div></td>
                    <td className="odots px-3 py-2">{c.steps.map((_, i) => <i key={i} className={i < p.step || ["done", "replied"].includes(p.state) ? "d" : i === p.step && ["active", "task", "paused"].includes(p.state) ? "c" : ""} />)}</td>
                    <td className="px-3 py-2"><span className={`pill ${scls || "bg-[#eef1f5] text-[var(--muted)]"}`}>{sl}</span><div className="muted text-xs">étape {Math.min(p.step + 1, c.steps.length)}/{c.steps.length}{p.shift ? ` · décalé de ${p.shift} j` : ""}</div></td>
                    <td className="px-3 py-2">{p.next}{p.nextAt && ["active", "task", "paused"].includes(p.state) && <div className="muted text-xs">{p.nextAt.includes("T00:00:00.000Z") ? `le ${fmtDate(p.nextAt.slice(0, 10))}` : new Date(p.nextAt).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</div>}</td>
                    <td className={`px-3 py-2 ${p.personalized ? "font-semibold" : "muted"}`}>{p.personalized ? "Personnalisé" : "Template"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right"><span className={`av mr-1 inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold ${p.owner === "PM" ? "bg-[var(--green)] text-white" : "bg-[#eef1f5] text-[var(--navy)]"}`} title={`Propriétaire : ${ownerName(p.owner)}`}>{p.owner}</span> <button type="button" className="btn-sm" onClick={() => openContact(p.contactId)}>Personnaliser</button> {c.status !== "done" && ["active", "task", "paused"].includes(p.state) || c.status === "draft" ? <button type="button" className="btn-sm border-0" title="Retirer de la campaign" disabled={pending} onClick={() => { if (confirm(`Retirer ${p.fn} ${p.ln} de la campaign ?`)) act(() => removeProspect(p.id)); }}>×</button> : null}</td>
                  </tr>
                ); })}
                {!prospects.length && <tr><td colSpan={6} className="muted px-3 py-5 text-center">Aucun prospect.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === "etapes" && (
        <div className="mt-4">
          <div className="flex flex-wrap items-center gap-2"><h3 className="text-[15px] font-semibold text-[var(--navy)]">{c.status === "draft" ? "Ajuster les étapes avant le lancement" : "Étapes"}</h3><span className="muted text-sm">{running ? `Les ${c.lockedSteps} première${c.lockedSteps > 1 ? "s" : ""} étape${c.lockedSteps > 1 ? "s sont enclenchées" : " est enclenchée"} : seules les suivantes se modifient. Chaque modification va dans l'historique.` : "Seule cette campaign change, pas le template. Changer un écart décale toutes les étapes suivantes. Les messages personnalisés d'un prospect sont conservés."}</span></div>
          <div className="mt-2"><StepsEditor steps={steps} onChange={(s) => { setSteps(s); setDirty(true); }} locked={running ? c.lockedSteps : 0} anchored={!!c.anchor} /></div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {c.status === "draft" && <label className="toggle"><input type="checkbox" className="accent-[var(--green)]" checked={also} onChange={(e) => setAlso(e.target.checked)} /> Enregistrer aussi comme nouveau template (variante)</label>}
            <span className="flex-1" />
            <button type="button" className="btn" disabled={pending || !dirty} onClick={saveSteps}>Enregistrer les étapes</button>
            {c.status === "draft" && <button type="button" className="btn-primary" disabled={pending} onClick={launch}>▶ Lancer la campaign{c.dryRun ? " · mode essai" : ""}</button>}
          </div>
          {c.dryRun && <p className="muted mt-2 text-xs">Mode essai : le moteur planifie tout, mais rien ne part. On passe en envois réels depuis cette page (ou depuis Règles) après validation avec Paul.</p>}
        </div>
      )}

      {tab === "historique" && (
        <ul className="mt-4 flex flex-col gap-1.5 text-sm">{[...c.changeLog].reverse().map((e, i) => <li key={i} className="flex gap-3"><span className="muted w-36 shrink-0 text-xs">{new Date(e.at).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" })}</span><b className="w-12 shrink-0">{ownerName(e.by) || e.by}</b><span>{e.text}</span></li>)}{!c.changeLog.length && <li className="muted">Aucune modification.</li>}</ul>
      )}
      <span className="hidden">{me}</span>
    </section>
  );
}
