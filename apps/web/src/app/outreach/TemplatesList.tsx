"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { TemplateRow } from "@/lib/outreach/queries";
import { duplicateTemplate, deleteTemplate } from "@/app/actions/outreach";

/** Liste des templates : nom, objet du premier email, étapes, profils ; Dupliquer · Créer une campaign. */
export default function TemplatesList({ templates }: { templates: TemplateRow[] }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [msg, setMsg] = useState("");
  const dup = (id: string) => start(async () => { const r = await duplicateTemplate(id); if (r.ok && r.id) router.push(`/outreach/templates/${r.id}`); else if (!r.ok) setMsg(r.error); });
  const del = (t: TemplateRow) => { if (!confirm(`Retirer le template « ${t.name} » ? Les campaigns existantes ne changent pas.`)) return; start(async () => { const r = await deleteTemplate(t.id); if (!r.ok) setMsg(r.error); router.refresh(); }); };
  return (
    <section className="card">
      <div className="mb-3 flex flex-wrap items-start gap-3">
        <p className="muted max-w-3xl text-sm">Les templates sont tes séquences de départ. Duplique-les pour créer une variante, ou crée directement une campaign : elle en copie les étapes, que tu ajustes avant de lancer. Les textes des templates de Paul sont importés tels quels.</p>
        <span className="flex-1" /><Link href="/outreach/templates/nouveau" className="btn-primary">+ Nouveau template</Link>
      </div>
      {msg && <p className="mb-2 text-sm text-[var(--red)]">{msg}</p>}
      <div className="overflow-x-auto rounded-[10px] border border-[var(--line)]">
        <table className="w-full border-collapse text-sm">
          <thead><tr><th className="px-3 py-2.5">Template</th><th className="px-3 py-2.5">Objet du premier email</th><th className="px-3 py-2.5">Étapes</th><th className="px-3 py-2.5">Profils cibles</th><th className="px-3 py-2.5">Campaigns</th><th className="px-3 py-2.5"></th></tr></thead>
          <tbody>
            {templates.map((t) => (
              <tr key={t.id}>
                <td className="px-3 py-2.5"><Link className="font-semibold text-[var(--navy)] hover:underline" href={`/outreach/templates/${t.id}`}>{t.name}</Link>{t.anchor && <div className="muted text-xs">calé sur {t.anchor.label || "l'évènement"} · {t.anchor.date.split("-").reverse().join("/")}</div>}</td>
                <td className="px-3 py-2.5">{t.subject || <span className="muted">—</span>}</td>
                <td className="px-3 py-2.5">{t.steps}</td>
                <td className="muted max-w-[320px] truncate px-3 py-2.5 text-xs" title={t.targets}>{t.targets}</td>
                <td className="px-3 py-2.5">{t.campaigns}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right"><button type="button" className="btn-sm" disabled={pending} onClick={() => dup(t.id)}>Dupliquer</button> <Link href={`/outreach/campaigns/new?template=${t.id}`} className="btn-sm border-[var(--green)] bg-[var(--green)] text-white">Créer une campaign</Link> <button type="button" className="btn-sm border-0" disabled={pending} onClick={() => del(t)} title="Retirer">×</button></td>
              </tr>
            ))}
            {!templates.length && <tr><td colSpan={6} className="muted px-3 py-6 text-center">Aucun template.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
