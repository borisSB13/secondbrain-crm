import "server-only";
import { getDb } from "@/lib/db";
import { sanitizeSteps, sanitizeRules, OUTREACH_TEMPLATE_SEED as seed } from "@sbcrm/core";

/** Les 4 templates validés par Paul sont créés à la première visite (textes importés tels quels, jamais réécrits). */
export async function ensureOutreachTemplates(): Promise<void> {
  const db = getDb();
  if ((await db.outreachTemplate.count()) > 0) return;
  for (const t of seed) {
    await db.outreachTemplate.upsert({ where: { legacyKey: t.key }, update: {}, create: { legacyKey: t.key, name: t.name, purpose: t.purpose, targets: t.targets, note: t.note, anchor: t.anchor ? { ...t.anchor } : undefined, rules: sanitizeRules(t.rules) as object, steps: sanitizeSteps(t.steps) as object[], createdBy: "PM" } });
  }
}
