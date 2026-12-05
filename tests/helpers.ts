import { readFile } from "node:fs/promises";
import path from "node:path";
import { evKey } from "@sbcrm/core";

export const TEST_DB = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? "postgresql://sbcrm@127.0.0.1:5433/sbcrm_test";

/** Charge la fixture en remplaçant les marqueurs __KEY_x__ par les vraies clés hachées. */
export async function loadMiniExport(): Promise<unknown> {
  let txt = await readFile(path.resolve(__dirname, "fixtures/mini-export.json"), "utf8");
  txt = txt.replaceAll("__KEY_SALON_A__", evKey("Salon A 2026")).replaceAll("__KEY_OLD_SALON_A__", evKey("Old Salon A")).replaceAll("__KEY_DELETED__", evKey("Salon supprimé"));
  return JSON.parse(txt);
}

/** Vide toutes les tables métier de la base de test (ordre géré par TRUNCATE … CASCADE). */
export async function resetDb(pool: { query: (sql: string) => Promise<unknown> }): Promise<void> {
  await pool.query(`TRUNCATE users, accounts, contacts, events, contact_events, call_list_entries, account_event_tracking, interactions,
    interaction_participants, notion_note_links, granola_meetings, event_photos, event_assignments, value_lists, value_aliases,
    app_settings, import_runs, audit_log, ai_summaries, ai_runs, import_archives RESTART IDENTITY CASCADE`);
}
