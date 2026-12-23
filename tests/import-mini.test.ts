import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { writeFile, mkdtemp } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import pg from "pg";
import { loadMiniExport, TEST_DB, resetDb } from "./helpers.ts";
import { prepare, parseExport } from "../scripts/lib/import-core.ts";
import { runImport } from "../scripts/import-export.ts";
import { evKey } from "@sbcrm/core";

describe("prepare() sur la fixture synthétique (pur, sans base)", () => {
  it("transforme et applique les règles", async () => {
    const P = prepare(parseExport(await loadMiniExport()));
    expect(P.accounts.map((a) => a.id)).toEqual(["acme", "beta"]); // le compte supprimé est exclu
    const acme = P.accounts[0];
    expect(acme.field_reps).toBeNull(); // "50 en France" non numérique → extra.sa
    expect((acme.extra as { value: Record<string, unknown> }).value).toMatchObject({ sa: "50 en France", cu: "u_old", customField: 42 });
    expect(acme.status).toBe("5. Customer");
    expect(acme.suggestions_dismissed).toEqual(["nba|nothing"]);
    // évènements : 2 configurés, l'alias « Old Salon A » pointe sur Salon A, « Salon supprimé » est retiré
    expect(P.events.map((e) => e.id)).toEqual(["Salon A 2026", "Salon B – Contacts"]);
    expect(P.eventByKey.get(evKey("Old Salon A"))).toBe("Salon A 2026");
    expect(P.eventByKey.get(evKey("Salon supprimé"))).toBe("");
    // suivi compte : les 2 clés (actuelle + ancienne) convergent sur Salon A → 1 ligne
    expect(P.accountTracking).toHaveLength(1);
    expect(P.accountTracking[0]).toMatchObject({ account_id: "acme", event_id: "Salon A 2026", added_manually: true });
    expect((P.accountTracking[0].data as { value: Record<string, unknown> }).value).toMatchObject({ by: "PM", v: 1, add: true });
    // contacts : alias statut + catégorie, key people, mauvais numéros
    const c1 = P.contacts.find((c) => c.id === "c1")!;
    expect(c1.status).toBe("Not interested");
    expect(c1.job_category).toBe("IT");
    expect(c1.is_key_people).toBe(true);
    expect(c1.bad_phones).toEqual(["+33 6 00 00 00 09"]);
    expect(c1.bad_emails).toEqual(["old@acme.test"]);
    expect(c1.search_text).toContain("elodie durand");
    expect(P.contacts.find((c) => c.id === "c5")).toBeUndefined();
    expect(P.managerUpdates).toEqual([{ id: "c2", managerId: "c1" }]);
    // inscriptions : Salon A (fusion de 3 clés), Salon B pour c3 ; le salon retiré ne crée rien
    const ce1 = P.contactEvents.filter((e) => e.contact_id === "c1");
    expect(ce1).toHaveLength(1);
    expect(ce1[0].event_id).toBe("Salon A 2026");
    expect((ce1[0].met as { value: { nt: string } }).value.nt).toBe("ancienne clé"); // la dernière clé lue gagne (ancienne clé après la clé actuelle dans la fixture)
    expect(P.contactEvents.find((e) => e.contact_id === "c3")?.event_id).toBe("Salon B – Contacts");
    // cold call : PM:null retiré, PM vide pour c3 conservé (dans la liste sans date)
    expect(P.callListEntries.map((e) => `${e.owner_code}:${e.contact_id}`).sort()).toEqual(["BL:c1", "PM:c3"]);
    expect(P.callListEntries.find((e) => e.contact_id === "c1")!.callback_date).toBe("2026-12-10");
    // interactions : la supprimée est exclue, participants dédupliqués et filtrés, date réparée
    expect(P.interactions.map((i) => i.id)).toEqual(["i1", "i2", "i3"]);
    expect(P.participants.filter((p) => p.interaction_id === "i2").map((p) => `${p.contact_id}${p.is_primary ? "*" : ""}`)).toEqual(["c3*", "c4"]);
    expect(P.interactions.find((i) => i.id === "i1")).toMatchObject({ second_meeting_date: "2026-11-25", call_outcome: "int", source: "manual" });
    expect(P.interactions.find((i) => i.id === "i2")).toMatchObject({ source: "granola", granola_id: "not_1", approved: true, account_id: "beta" });
    expect(P.interactions.find((i) => i.id === "i3")!.date).toBe("2025-09-30");
    // orphelins et docs
    expect(P.skipped.notionLinks).toBe(1);
    expect(P.notionNoteLinks).toHaveLength(1);
    expect(P.eventPhotos).toHaveLength(1);
    expect(P.eventAssignments.map((a) => `${a.owner_code}:${(a.contact_ids as string[]).join()}`)).toEqual(["BL:c1", "PM:c2"]);
    expect(P.aiSummaries.map((s) => `${s.entity}:${s.entity_id}:${s.kind}`).sort()).toEqual(["account:acme:summary", "contact:c1:summary"]);
    expect(P.importRuns).toHaveLength(1);
    expect(P.appSettings.map((s) => s.key).sort()).toEqual(["call", "constants"]); expect(P.pipelineFromExport).toBe(false);
  });
});

describe("runImport() sur la fixture (base de test)", () => {
  let pool: pg.Pool; let file: string;
  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: TEST_DB });
    await resetDb(pool);
    const dir = await mkdtemp(path.join(os.tmpdir(), "sbcrm-"));
    file = path.join(dir, "mini.json");
    await writeFile(file, JSON.stringify(await loadMiniExport()));
  });
  afterAll(async () => { await pool.end(); });

  it("importe, vérifie les comptes et reste idempotent", async () => {
    const r1 = await runImport(file, { connectionString: TEST_DB, archive: false, log: () => {} });
    expect(r1.ok).toBe(true);
    expect(r1.actual).toEqual({ accounts: 2, contacts: 4, interactions: 3, notionLinks: 1, granolaMeetings: 1, eventDocs: 2, events: 2 });
    const r2 = await runImport(file, { connectionString: TEST_DB, archive: false, log: () => {} });
    expect(r2.ok).toBe(true);
    const { rows } = await pool.query(`SELECT (SELECT count(*)::int FROM contacts) AS c, (SELECT count(*)::int FROM interaction_participants) AS p, (SELECT count(*)::int FROM call_list_entries) AS cl, (SELECT count(*)::int FROM import_archives) AS ia`);
    expect(rows[0]).toEqual({ c: 4, p: 4, cl: 2, ia: 2 });
    const mgr = await pool.query(`SELECT manager_id FROM contacts WHERE id = 'c2'`);
    expect(mgr.rows[0].manager_id).toBe("c1");
    const photo = await pool.query(`SELECT blob_url FROM event_photos`);
    expect(photo.rows[0].blob_url).toMatch(/event-photos/);
  });

  it("annule tout si les comptes ne correspondent pas", async () => {
    const bad = (await loadMiniExport()) as { counts: { contacts: number } };
    bad.counts.contacts = 99;
    const f2 = file.replace("mini.json", "bad.json");
    await writeFile(f2, JSON.stringify(bad));
    await pool.query(`DELETE FROM app_settings WHERE key = 'call'`);
    await expect(runImport(f2, { connectionString: TEST_DB, archive: false, log: () => {} })).rejects.toThrow(/contacts : attendu 99/);
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM app_settings WHERE key = 'call'`);
    expect(rows[0].n).toBe(0); // rollback : la ligne supprimée n'a pas été réécrite
  });
});
