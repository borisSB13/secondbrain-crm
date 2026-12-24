import "server-only";
import { getDb } from "@/lib/db";
import { normalizeOutreachSettings, type OutreachSettings } from "@sbcrm/core";

export const OUTREACH_SETTINGS_KEY = "outreach";

/** Règles (fenêtre, rythme, plafonds, garde-fous, mode essai), partagées par toutes les campaigns. */
export async function outreachSettings(): Promise<OutreachSettings> {
  const row = await getDb().appSetting.findUnique({ where: { key: OUTREACH_SETTINGS_KEY } });
  return normalizeOutreachSettings(row?.value ?? null);
}
export async function writeOutreachSettings(s: OutreachSettings): Promise<void> {
  await getDb().appSetting.upsert({ where: { key: OUTREACH_SETTINGS_KEY }, create: { key: OUTREACH_SETTINGS_KEY, value: { ...s } }, update: { value: { ...s } } });
}
