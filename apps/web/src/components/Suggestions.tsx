"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { resolveSuggestion } from "@/app/actions/accounts";
import { generateSuggestions } from "@/app/actions/ai";
import { fmtDate, ownerName } from "@/lib/format";

const FIELD_LABEL: Record<string, string> = { sa: "Commerciaux terrain", crm: "CRM", nba: "NBA", rfp: "Outil RFP", vr: "Voice reporting", mk: "Outil marketing" };
export type Suggestion = { f: string; v: string; ev?: string; src?: string };

/**
 * « Infos détectées dans les notes » : bouton d'analyse IA (usage n° 5) et pastilles à accepter ou rejeter.
 * `items` = suggestions encore à valider ; `current` = valeur actuelle du champ.
 */
export default function Suggestions({ accountId, items, current, last, enabled }: { accountId: string; items: Suggestion[]; current: Record<string, string>; last: { t: number; by: string } | null; enabled: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ err?: boolean; text: string } | null>(null);
  if (!enabled && !items.length) return null;
  const analyse = () => { setBusy(true); setMsg(null); start(async () => {
    const r = await generateSuggestions(accountId);
    setBusy(false);
    if (!r.ok) setMsg({ err: true, text: r.error });
    else { setMsg({ text: r.data.pending ? `${r.data.pending} info${r.data.pending > 1 ? "s" : ""} trouvée${r.data.pending > 1 ? "s" : ""} : à valider ci-dessous` : "Analyse terminée : rien de nouveau dans les notes" }); router.refresh(); }
  }); };
  return (
    <div className={`rounded-md border px-2 py-1.5 ${items.length ? "border-amber-300 bg-amber-50" : "border-dashed border-zinc-200"}`}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-violet-600">✦</span><b>Infos détectées dans les notes</b>
        {items.length > 0 && <span className="rounded bg-amber-200 px-1.5 text-xs text-amber-900">{items.length} à valider</span>}
        <span className="flex-1" />
        {enabled && <button type="button" className="btn-sm" onClick={analyse} disabled={busy || pending} title="Cherche dans les notes Notion, les interactions et les notes des contacts : reps, CRM, NBA, tender, visit reports, marketing. Rien n'est modifié sans ton accord.">{busy ? "Analyse des notes…" : last ? "↻ Réanalyser" : "✦ Analyser les notes"}</button>}
      </div>
      {msg && <div className={`mt-1 text-xs ${msg.err ? "text-red-700" : "text-emerald-700"}`}>{msg.text}</div>}
      {!items.length && !busy && !msg && <div className="muted mt-1 text-xs">{last ? `Dernière analyse le ${fmtDate(new Date(last.t))}${last.by ? " par " + ownerName(last.by) : ""} · rien de nouveau à proposer.` : "Cherche dans les notes Notion, les interactions et les notes des contacts le nombre de reps, le CRM, le NBA, le tender, les visit reports et le marketing. Rien n'est modifié sans ton accord."}</div>}
      {items.length > 0 && (
        <div className="mt-1 flex flex-col gap-1">
          {items.map((s, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 rounded bg-white/70 px-2 py-1 text-sm">
              <span className="w-32 text-xs text-zinc-500">{FIELD_LABEL[s.f] ?? s.f}</span>
              <span>{current[s.f] ? <><span className="text-zinc-400 line-through">{current[s.f]}</span> → </> : null}<b>{s.v}</b></span>
              {(s.ev || s.src) && <span className="text-xs text-zinc-600" title={s.src}>{s.ev ? `« ${s.ev.slice(0, 160)}${s.ev.length > 160 ? "…" : ""} »` : ""}{s.src ? <span className="text-zinc-400"> — {s.src}</span> : null}</span>}
              <span className="ml-auto flex gap-1">
                <button type="button" className="btn-sm btn-primary" disabled={pending} onClick={() => start(async () => { await resolveSuggestion(accountId, s.f, s.v, true); router.refresh(); })} aria-label={`Appliquer ${s.v}`}>Appliquer</button>
                <button type="button" className="btn-sm" disabled={pending} onClick={() => start(async () => { await resolveSuggestion(accountId, s.f, s.v, false); router.refresh(); })} aria-label="Ignorer la suggestion">Ignorer</button>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
