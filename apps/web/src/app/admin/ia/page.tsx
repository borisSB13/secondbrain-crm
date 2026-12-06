import Link from "next/link";
import { getDb } from "@/lib/db";
import { aiStatus } from "@/lib/ai";
import { notionReadAvailable } from "@/lib/notion/pages";
import { describeAiConfig } from "@sbcrm/ai";
import { fmtDate } from "@/lib/format";

export const dynamic = "force-dynamic";

const FEATURES: Record<string, string> = { contact_summary: "Synthèse contact", account_summary: "Synthèse compte", event_brief: "Brief salon", note_context: "Brief « Contexte » de note", account_suggestions: "Suggestions de champs" };

/** Admin › IA : fournisseur configuré, modèles, et journal `ai_runs` (jamais le contenu des prompts). */
export default async function AdminAiPage() {
  const db = getDb();
  const [runs, totals] = await Promise.all([
    db.aiRun.findMany({ orderBy: { at: "desc" }, take: 50 }),
    db.aiRun.groupBy({ by: ["feature", "status"], _count: { _all: true }, _sum: { inputTokens: true, outputTokens: true }, _avg: { durationMs: true } }),
  ]);
  const st = aiStatus(); const cfg = describeAiConfig(process.env);
  const feats = [...new Set(totals.map((t) => t.feature))].sort();
  return (
    <div className="flex flex-col gap-4">
      <div className="text-sm text-zinc-500"><Link className="link" href="/admin">Admin</Link> › IA</div>
      <section className="card">
        <h1 className="text-xl font-semibold">Intelligence artificielle</h1>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-zinc-500">État</dt><dd>{st.enabled ? <span className="text-emerald-700">activée</span> : <span className="text-amber-700">désactivée</span>}{st.error && <span className="ml-2 text-red-700">{st.error}</span>}</dd>
          <dt className="text-zinc-500">Fournisseur</dt><dd><code>{cfg.provider}</code> <span className="text-zinc-400">(variable AI_PROVIDER : azure-foundry · azure-openai · anthropic · mock · none)</span></dd>
          <dt className="text-zinc-500">Point d'accès</dt><dd>{cfg.endpoint || "—"}</dd>
          <dt className="text-zinc-500">Authentification</dt><dd>{cfg.auth}</dd>
          <dt className="text-zinc-500">Modèles</dt><dd>fast <code>{cfg.models.fast || "(défaut)"}</code> · default <code>{cfg.models.default || "(défaut)"}</code> · smart <code>{cfg.models.smart || "(défaut)"}</code></dd>
          <dt className="text-zinc-500">Notion</dt><dd>{notionReadAvailable() ? "lecture des pages activée (NOTION_TOKEN)" : "pas de NOTION_TOKEN : les prompts ne reçoivent pas le texte des notes Notion"}</dd>
        </dl>
      </section>
      <section className="card">
        <h2 className="font-semibold">Totaux par usage</h2>
        {feats.length === 0 ? <p className="muted mt-1 text-sm">Aucun appel IA pour l'instant.</p> : (
          <table className="mt-2 w-full text-sm"><thead><tr className="text-left text-xs text-zinc-500"><th>Usage</th><th>Statut</th><th className="text-right">Appels</th><th className="text-right">Tokens entrée</th><th className="text-right">Tokens sortie</th><th className="text-right">Durée moy.</th></tr></thead>
            <tbody>{totals.sort((a, b) => a.feature.localeCompare(b.feature) || a.status.localeCompare(b.status)).map((t, i) => <tr key={i} className="border-t border-zinc-100"><td>{FEATURES[t.feature] ?? t.feature}</td><td><Status s={t.status} /></td><td className="text-right">{t._count._all}</td><td className="text-right">{(t._sum.inputTokens ?? 0).toLocaleString("fr-FR")}</td><td className="text-right">{(t._sum.outputTokens ?? 0).toLocaleString("fr-FR")}</td><td className="text-right">{Math.round((t._avg.durationMs ?? 0) / 100) / 10} s</td></tr>)}</tbody></table>
        )}
      </section>
      <section className="card">
        <h2 className="font-semibold">50 derniers appels</h2>
        <table className="mt-2 w-full text-sm"><thead><tr className="text-left text-xs text-zinc-500"><th>Date</th><th>Usage</th><th>Fournisseur · modèle</th><th>Statut</th><th className="text-right">Tokens</th><th className="text-right">Durée</th></tr></thead>
          <tbody>{runs.map((r) => <tr key={r.id} className="border-t border-zinc-100"><td className="whitespace-nowrap">{fmtDate(r.at)} {r.at.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</td><td>{FEATURES[r.feature] ?? r.feature}</td><td>{r.provider}{r.model ? ` · ${r.model}` : ""} <span className="text-zinc-400">({r.tier})</span></td><td><Status s={r.status} />{r.error && <span className="ml-1 text-xs text-red-700">{r.error}</span>}</td><td className="text-right">{r.inputTokens ?? "—"} / {r.outputTokens ?? "—"}</td><td className="text-right">{r.durationMs != null ? `${Math.round(r.durationMs / 100) / 10} s` : "—"}</td></tr>)}</tbody></table>
      </section>
    </div>
  );
}

function Status({ s }: { s: string }) {
  const cls = s === "ok" ? "bg-emerald-100 text-emerald-800" : s === "ok_retry" ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-800";
  return <span className={`rounded px-1.5 text-xs ${cls}`}>{s === "ok" ? "ok" : s === "ok_retry" ? "ok (2e essai)" : "erreur"}</span>;
}
