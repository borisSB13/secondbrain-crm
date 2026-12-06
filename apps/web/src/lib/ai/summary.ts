import "server-only";
import type { SummaryRecord, SummaryContent } from "@/app/actions/ai";

type Row = { content: unknown; generatedAt: Date; generatedBy: string } | null | undefined;

/** Ligne `ai_summaries` → enregistrement sérialisable pour le composant client. */
export function summaryRecord(row: Row): SummaryRecord | null {
  if (!row) return null;
  const c = (row.content ?? {}) as Partial<SummaryContent>;
  if (!c.sections?.length) return null;
  return { content: { sections: c.sections, meta: c.meta ?? { n: 0, nn: 0 } }, generatedAt: row.generatedAt.toISOString(), generatedBy: row.generatedBy };
}

/** Nombre d'interactions ajoutées depuis la génération (fraîcheur, `aisFresh`). */
export function newSince(row: Row, interactions: { date: Date; createdAt: Date }[]): number {
  if (!row) return 0;
  const t = row.generatedAt.getTime(); const day = row.generatedAt.toISOString().slice(0, 10);
  return interactions.filter((i) => i.createdAt.getTime() > t || i.date.toISOString().slice(0, 10) > day).length;
}
