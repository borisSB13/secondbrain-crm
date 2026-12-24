#!/usr/bin/env tsx
/**
 * Import idempotent d'un export « sbcrm-export v2 » dans la base.
 *
 *   npm run import -- <fichier.json> [--users BL=email,PM=email] [--dry-run] [--no-archive] [--sample 10x2]
 *
 * --sample N x M : test d'import sur N comptes × M contacts (listes de valeurs, évènements et réglages en entier) ;
 *   le contrôle des comptes de l'export ne s'applique pas, le rapport donne les volumes de l'échantillon.
 *
 * - Une seule transaction : si les comptes finaux ne correspondent pas à `counts`, tout est annulé.
 * - Upsert par id : relancer sur le même fichier ne crée rien en double.
 * - Archive le fichier d'export (Blob Storage `imports/`, ou ./data/imports en local).
 */
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import pg from "pg";
import { parseExport } from "./lib/import-core";
import { prepare, sampleOf, type SampleSpec } from "./lib/import-core";
import { upsertRows, count, json } from "./lib/pg-bulk";
import { archiveFile, archiveBuffer } from "./lib/archive";

export interface ImportReport {
  file: string; exportedAt: string; expected: Record<string, number>; actual: Record<string, number>;
  skipped: Record<string, number>; ok: boolean; mismatches: string[]; warnings: string[]; details: Record<string, number>; archiveUrl: string; durationMs: number; sample?: SampleSpec | null;
}

export async function runImport(file: string, opts: { connectionString?: string; userEmails?: Record<string, string>; dryRun?: boolean; archive?: boolean; sample?: SampleSpec | null; log?: (s: string) => void } = {}): Promise<ImportReport> {
  const log = opts.log ?? ((s: string) => console.log(s));
  const t0 = Date.now();
  const raw = JSON.parse(await readFile(file, "utf8"));
  const ex = parseExport(raw);
  log(`Export ${ex.app} v${ex.version} du ${ex.exportedAt} par ${ex.exportedBy ?? "?"}`);
  const full = prepare(ex, { userEmails: opts.userEmails });
  const P = opts.sample ? sampleOf(full, opts.sample) : full;
  if (opts.sample) log(`Échantillon demandé : ${opts.sample.accounts} comptes × ${opts.sample.contacts} contacts (sur ${full.accounts.length} comptes et ${full.contacts.length} contacts dans l'export)`);
  log(`Préparé : ${P.accounts.length} comptes, ${P.contacts.length} contacts, ${P.interactions.length} interactions (${P.participants.length} participants), ${P.contactEvents.length} inscriptions, ${P.callListEntries.length} entrées cold call, ${P.deals.length} deals`);

  const pool = new pg.Pool({ connectionString: opts.connectionString ?? process.env.DATABASE_URL, max: 2 });
  const client = await pool.connect();
  const details: Record<string, number> = {};
  const importedContactIds = P.contacts.map((r) => r.id as string);
  const importedInteractionIds = P.interactions.map((r) => r.id as string);
  const importedAccountIds = P.accounts.map((r) => r.id as string);
  let archiveUrl = "";
  try {
    await client.query("BEGIN");
    details.users = await upsertRows(client, "users", P.users, ["id"], { noUpdate: ["email"] });
    // l'email passé en option ne remplace jamais un email déjà renseigné dans l'app
    for (const u of P.users) if (u.email) await client.query(`UPDATE users SET email = $2 WHERE id = $1 AND email IS NULL`, [u.id, u.email]);
    details.value_lists = await upsertRows(client, "value_lists", P.valueLists, ["kind", "value"]);
    details.value_aliases = await upsertRows(client, "value_aliases", P.valueAliases, ["kind", "old_value"]);
    details.events = await upsertRows(client, "events", P.events, ["id"]);
    details.accounts = await upsertRows(client, "accounts", P.accounts, ["id"]);
    details.contacts = await upsertRows(client, "contacts", P.contacts, ["id"]);
    // managers en second passage (auto-référence)
    for (let i = 0; i < P.managerUpdates.length; i += 500) {
      const slice = P.managerUpdates.slice(i, i + 500);
      await client.query(`UPDATE contacts AS c SET manager_id = v.mgr FROM (SELECT unnest($1::text[]) AS id, unnest($2::text[]) AS mgr) AS v WHERE c.id = v.id`, [slice.map((m) => m.id), slice.map((m) => m.managerId)]);
    }
    details.managers = P.managerUpdates.length;
    // tables enfants : on repart de zéro pour les entités importées (idempotence stricte)
    await client.query(`DELETE FROM contact_events WHERE contact_id = ANY($1)`, [importedContactIds]);
    await client.query(`DELETE FROM call_list_entries WHERE contact_id = ANY($1)`, [importedContactIds]);
    await client.query(`DELETE FROM account_event_tracking WHERE account_id = ANY($1)`, [importedAccountIds]);
    await client.query(`DELETE FROM interaction_participants WHERE interaction_id = ANY($1)`, [importedInteractionIds]);
    details.contact_events = await upsertRows(client, "contact_events", P.contactEvents, ["contact_id", "event_id"]);
    details.call_list_entries = await upsertRows(client, "call_list_entries", P.callListEntries, ["contact_id", "owner_code"]);
    details.account_event_tracking = await upsertRows(client, "account_event_tracking", P.accountTracking, ["account_id", "event_id"]);
    details.interactions = await upsertRows(client, "interactions", P.interactions, ["id"]);
    details.interaction_participants = await upsertRows(client, "interaction_participants", P.participants, ["interaction_id", "contact_id"]);
    details.notion_note_links = await upsertRows(client, "notion_note_links", P.notionNoteLinks, ["account_id", "page_key"]);
    details.granola_meetings = await upsertRows(client, "granola_meetings", P.granolaMeetings, ["id"]);
    details.event_assignments = await upsertRows(client, "event_assignments", P.eventAssignments, ["event_id", "owner_code"]);
    details.ai_summaries = await upsertRows(client, "ai_summaries", P.aiSummaries, ["entity", "entity_id", "kind"]);
    details.import_runs = await upsertRows(client, "import_runs", P.importRuns, ["id"]);
    details.app_settings = await upsertRows(client, "app_settings", P.appSettings, ["key"]);
    // réglages pipeline : repris de l'export s'il en a (settings.pipe), sinon créés une seule fois (objectifs saisis dans l'app conservés)
    if (P.pipelineFromExport) await upsertRows(client, "app_settings", [P.pipelineSetting], ["key"]);
    else await client.query(`INSERT INTO app_settings (key, value, updated_at) VALUES ($1, $2, now()) ON CONFLICT (key) DO NOTHING`, [P.pipelineSetting.key, JSON.stringify((P.pipelineSetting.value as { value: unknown }).value)]);
    // pipeline : deals (idempotent par id) et leur historique repris de l'export
    details.deals = await upsertRows(client, "deals", P.deals, ["id"]);
    await client.query(`DELETE FROM deal_history WHERE deal_id = ANY($1)`, [P.deals.map((r) => r.id as string)]);
    details.deal_history = await upsertRows(client, "deal_history", P.dealHistory, ["id"]);
    // photos : data URL → Blob
    const photoRows = [];
    for (const ph of P.eventPhotos) {
      let blobUrl = "";
      const m = ph.dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (m && !opts.dryRun) blobUrl = await archiveBuffer(Buffer.from(m[2], "base64"), "event-photos", `${ph.eventId.replace(/[^\w.-]+/g, "_")}/${ph.contactId}.${m[1].split("/")[1] ?? "bin"}`, m[1]);
      photoRows.push({ id: `ph_${ph.eventId}_${ph.contactId}`.slice(0, 190), contact_id: ph.contactId, event_id: ph.eventId, blob_url: blobUrl, source: ph.source, by: ph.by, created_at: ph.createdAt ?? new Date(), expires_at: null });
    }
    details.event_photos = await upsertRows(client, "event_photos", photoRows, ["contact_id", "event_id"]);

    // --- contrôle des comptes
    const inIds = (ids: string[]) => `id = ANY('{${ids.map((s) => `"${s.replace(/"/g, '\\"')}"`).join(",")}}'::text[])`;
    const actual: Record<string, number> = {
      accounts: await count(client, "accounts", `deleted_at IS NULL AND ${inIds(importedAccountIds)}`),
      contacts: await count(client, "contacts", `deleted_at IS NULL AND ${inIds(importedContactIds)}`),
      interactions: await count(client, "interactions", `deleted_at IS NULL AND ${inIds(importedInteractionIds)}`),
      // Liens Notion et réunions Granola : seules les lignes de l'export comptent (l'app en crée elle-même, via Granola)
      notionLinks: await count(client, "notion_note_links", `${inIds(P.notionNoteLinks.map((r) => r.page_key as string)).replace("id = ANY", "page_key = ANY")} AND ${inIds(importedAccountIds).replace("id = ANY", "account_id = ANY")}`),
      granolaMeetings: await count(client, "granola_meetings", inIds(P.granolaMeetings.map((r) => r.id as string))),
      // un doc « job » de l'export = une répartition par évènement (N lignes, une par utilisateur)
      eventDocs: (await count(client, "event_photos")) + ((await client.query(`SELECT count(DISTINCT event_id)::int AS n FROM event_assignments`)).rows[0].n as number),
      events: await count(client, "events"),
    };
    // Échantillon : le contrôle porte sur les volumes de l'échantillon, pas sur ceux de l'export.
    const expected: Record<string, number> = opts.sample
      ? { accounts: P.accounts.length, contacts: P.contacts.length, interactions: P.interactions.length, notionLinks: P.notionNoteLinks.length, events: ex.counts.events }
      : (ex.counts as Record<string, number>);
    if (opts.sample) { actual.notionLinks = await count(client, "notion_note_links", inIds(P.notionNoteLinks.map((r) => r.id as string))); }
    const mismatches: string[] = [];
    for (const k of Object.keys(expected)) {
      const exp = expected[k], act = actual[k] ?? -1, skp = P.skipped[k] ?? 0;
      // Les évènements dérivés des contacts (absents des réglages) sont tolérés en plus.
      const tolerated = k === "events" && act > exp && P.warnings.some((w) => w.includes("absent des réglages"));
      if (act + skp !== exp && !tolerated) mismatches.push(`${k} : attendu ${exp}, en base ${act}${skp ? ` + ${skp} orphelin(s) ignoré(s)` : ""}`);
    }
    const ok = mismatches.length === 0;
    const report: ImportReport = { file: path.basename(file), exportedAt: ex.exportedAt, expected, actual, skipped: P.skipped, ok, mismatches, warnings: P.warnings, details, archiveUrl: "", durationMs: 0, sample: opts.sample ?? null };
    if (!ok) throw new ImportMismatch(report);
    if (opts.dryRun) { await client.query("ROLLBACK"); log("Dry-run : transaction annulée."); }
    else {
      if (opts.archive !== false && !opts.sample) {
        const st = await stat(file);
        archiveUrl = await archiveFile(file, "imports", `${ex.exportedAt.replace(/[:.]/g, "-")}-${path.basename(file)}`);
        report.archiveUrl = archiveUrl;
        details.archiveBytes = st.size;
      }
      await client.query(`INSERT INTO import_archives (id, source, exported_at, blob_url, report, imported_at) VALUES ($1,$2,$3,$4,$5::jsonb, now())`, [`ia_${Date.now().toString(36)}`, path.basename(file), ex.exportedAt, archiveUrl, JSON.stringify({ ...report, durationMs: Date.now() - t0 })]);
      await client.query("COMMIT");
    }
    report.durationMs = Date.now() - t0;
    return report;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
}

export class ImportMismatch extends Error {
  constructor(public report: ImportReport) { super("Comptes incohérents : " + report.mismatches.join(" ; ")); }
}

function printReport(r: ImportReport) {
  const rows = Object.keys(r.expected).map((k) => [k, r.expected[k], r.actual[k]] as const);
  console.log("\nContrôle des comptes (attendu → en base)");
  for (const [k, e, a] of rows) { const s = r.skipped[k] ?? 0; console.log(`  ${(e === a + s ? "✓" : "✗")} ${k.padEnd(16)} ${String(e).padStart(6)} → ${String(a).padStart(6)}${s ? `  (+ ${s} orphelin${s > 1 ? "s" : ""} ignoré${s > 1 ? "s" : ""})` : ""}`); }
  console.log("\nLignes écrites par table");
  for (const [k, v] of Object.entries(r.details)) console.log(`  ${k.padEnd(26)} ${v}`);
  if (r.warnings.length) { console.log(`\nAvertissements (${r.warnings.length})`); for (const w of r.warnings.slice(0, 30)) console.log("  - " + w); if (r.warnings.length > 30) console.log(`  … et ${r.warnings.length - 30} autres`); }
  if (r.archiveUrl) console.log(`\nArchive : ${r.archiveUrl}`);
  console.log(`\n${r.ok ? "Import terminé" : "Import ANNULÉ"} en ${(r.durationMs / 1000).toFixed(1)} s`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith("--"));
  if (!file) { console.error("Usage : import-export.ts <fichier.json> [--users BL=email,PM=email] [--dry-run] [--no-archive]"); process.exit(2); }
  const usersArg = args.find((a) => a.startsWith("--users="))?.slice(8) ?? (args.includes("--users") ? args[args.indexOf("--users") + 1] : "");
  const userEmails = Object.fromEntries((usersArg ?? "").split(",").filter(Boolean).map((p) => p.split("=") as [string, string]));
  const sampleArg = args.find((a) => a.startsWith("--sample="))?.slice(9) ?? (args.includes("--sample") ? args[args.indexOf("--sample") + 1] : "");
  const sm = sampleArg?.match(/^(\d+)\s*[x×]\s*(\d+)$/i);
  if (sampleArg && !sm) { console.error("--sample attend NxM, par exemple 10x2"); process.exit(2); }
  runImport(path.resolve(file), { userEmails, dryRun: args.includes("--dry-run"), archive: !args.includes("--no-archive"), sample: sm ? { accounts: Number(sm[1]), contacts: Number(sm[2]) } : null })
    .then((r) => { printReport(r); process.exit(0); })
    .catch((e) => { if (e instanceof ImportMismatch) { printReport(e.report); } else console.error(e); process.exit(1); });
}
