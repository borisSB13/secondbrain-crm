import { fmtDate } from "@/lib/format";

type Content = { sections?: { title?: string; bullets?: string[] }[]; meta?: Record<string, unknown> };

/** Affichage d'une synthèse IA (sections + puces). La génération arrive à l'étape (d). */
export default function AiSummary({ title, content, generatedAt }: { title: string; content: Content | null; generatedAt?: Date | null }) {
  if (!content?.sections?.length) return null;
  return (
    <section className="card">
      <div className="mb-1 flex items-baseline gap-2"><h2 className="font-semibold">{title}</h2>{generatedAt && <span className="text-xs text-zinc-400">généré le {fmtDate(generatedAt)}</span>}</div>
      <div className="grid gap-3 md:grid-cols-2">
        {content.sections.map((s, i) => (
          <div key={i}><div className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">{s.title}</div><ul className="list-disc pl-4 text-sm text-zinc-700">{(s.bullets ?? []).map((b, k) => <li key={k}>{b}</li>)}</ul></div>
        ))}
      </div>
    </section>
  );
}
