import "server-only";
import { getDb } from "@/lib/db";
import { normalizeOutreachSettings, localParts, type OutreachSettings } from "@sbcrm/core";

export const OUTREACH_SETTINGS_KEY = "outreach";
/** Date du jour (AAAA-MM-JJ) à l'heure de Paris : les jours des campaigns se comptent sur cette base, pas en UTC. */
export const todayParis = (now = new Date()): string => localParts(now, "Europe/Paris").ymd;

/** Règles (fenêtre, rythme, plafonds, garde-fous, mode essai), partagées par toutes les campaigns. */
export async function outreachSettings(): Promise<OutreachSettings> {
  const row = await getDb().appSetting.findUnique({ where: { key: OUTREACH_SETTINGS_KEY } });
  return normalizeOutreachSettings(row?.value ?? null);
}
export async function writeOutreachSettings(s: OutreachSettings): Promise<void> {
  await getDb().appSetting.upsert({ where: { key: OUTREACH_SETTINGS_KEY }, create: { key: OUTREACH_SETTINGS_KEY, value: { ...s } }, update: { value: { ...s } } });
}
