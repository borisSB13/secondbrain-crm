/**
 * Test d'import sur l'export réel. Le fichier n'est pas dans le dépôt (données personnelles) :
 * définir SBCRM_EXPORT_FILE=/chemin/secondbrain-crm-export-AAAA-MM-JJ.json pour l'activer.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import pg from "pg";
import { TEST_DB, resetDb } from "./helpers.ts";
import { runImport, type ImportReport } from "../scripts/import-export.ts";

const FILE = process.env.SBCRM_EXPORT_FILE;

describe.skipIf(!FILE)("import de l'export réel", () => {
  let pool: pg.Pool; let report: ImportReport;
  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: TEST_DB });
    await resetDb(pool);
    report = await runImport(FILE!, { connectionString: TEST_DB, archive: false, log: () => {} });
  });
  afterAll(async () => { await pool.end(); });

  it("les comptes par table correspondent à counts (orphelins documentés)", () => {
    expect(report.ok).toBe(true);
    for (const k of Object.keys(report.expected)) expect(report.actual[k] + (report.skipped[k] ?? 0)).toBe(report.expected[k]);
    for (const w of report.warnings) expect(w).toMatch(/inexistante|inexploitable|ignoré|absent des réglages/);
  });

  it("le RDV MSD du 4/12/2026 est une seule interaction avec 3 participants", async () => {
    const { rows } = await pool.query(`
      SELECT i.id, i.text, array_agg(c.first_name || ' ' || c.last_name ORDER BY c.last_name) AS people
      FROM interactions i JOIN accounts a ON a.id = i.account_id
      JOIN interaction_participants p ON p.interaction_id = i.id JOIN contacts c ON c.id = p.contact_id
      WHERE a.name = 'MSD' AND i.date = '2026-12-04' AND i.type = 'RDV' GROUP BY i.id`);
    expect(rows).toHaveLength(1);
    expect(rows[0].people).toEqual(["Patrick Emberger", "Michael Gleixner", "Tom Wolf"]);
  });

  it("un participant secondaire voit la réunion dans son historique", async () => {
    const { rows } = await pool.query(`
      SELECT count(*)::int AS n FROM interaction_participants p JOIN contacts c ON c.id = p.contact_id
      WHERE c.first_name = 'Tom' AND c.last_name = 'Wolf' AND p.is_primary = false`);
    expect(rows[0].n).toBeGreaterThanOrEqual(1);
  });

  it("les alias sont appliqués à l'import", async () => {
    const dead = await pool.query(`SELECT count(*)::int AS n FROM contacts WHERE status = 'Dead'`);
    const crm = await pool.query(`SELECT count(*)::int AS n FROM contacts WHERE job_category = 'CRM'`);
    const oldEv = await pool.query(`SELECT count(*)::int AS n FROM events WHERE id LIKE 'Reuters Events:%'`);
    expect([dead.rows[0].n, crm.rows[0].n, oldEv.rows[0].n]).toEqual([0, 0, 0]);
  });

  it("chaque utilisateur a sa propre liste de cold call", async () => {
    const { rows } = await pool.query(`SELECT owner_code, count(*)::int AS n FROM call_list_entries GROUP BY owner_code ORDER BY owner_code`);
    expect(rows.map((r) => r.owner_code)).toEqual(["BL", "PM"]);
    expect(rows.every((r) => r.n > 0)).toBe(true);
  });

  it("les rencontres d'évènement sont rattachées aux bons évènements", async () => {
    const { rows } = await pool.query(`SELECT e.id, count(*)::int AS n FROM contact_events ce JOIN events e ON e.id = ce.event_id WHERE ce.met IS NOT NULL GROUP BY e.id ORDER BY n DESC`);
    expect(rows.length).toBeGreaterThanOrEqual(3);
    expect(rows[0].id).toBe("Veeva Summit 2026 – Contacts");
    const unmapped = await pool.query(`SELECT count(*)::int AS n FROM contacts WHERE extra ? 'evm_unmapped'`);
    expect(unmapped.rows[0].n).toBe(0);
  });
});
