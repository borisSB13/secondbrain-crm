import "server-only";
import * as XLSX from "xlsx";
import { getDb } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getConfig } from "@/lib/config";
import { norm, evKey, accKey, buildIndexes, resolveRecord, fileKey, type ImportRecord, type ImportDefaults, type Resolved } from "@sbcrm/core";
import { Prisma } from "@sbcrm/db";

/** Lecture d'un fichier Excel / CSV : feuilles et lignes (texte brut, 5 000 lignes max par feuille). */
export const MAX_ROWS = 5000;
export function readSpreadsheet(buf: Buffer, name: string): { sheets: { name: string; rows: string[][] }[] } {
  const isCsv = /\.(csv|txt)$/i.test(name);
  const wb = isCsv ? XLSX.read(buf.toString("utf8").replace(/^﻿/, ""), { type: "string", raw: true }) : XLSX.read(buf, { type: "buffer", cellDates: true });
  const sheets = wb.SheetNames.map((n) => {
    const ws = wb.Sheets[n];
    const rows = (XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: false, blankrows: false }) as unknown[][]).slice(0, MAX_ROWS + 15).map((r) => r.map((v) => String(v == null ? "" : v).trim()));
    return { name: n, rows };
  }).filter((s) => s.rows.length);
  return { sheets };
}

export type CheckedRecord = ImportRecord & Resolved & { accName: string };

/** Dédoublonnage contre la base : compte existant, doublon (email, LinkedIn, nom + compte, même nom), doublon interne au fichier. */
export async function checkRecords(records: ImportRecord[], defAcc: string): Promise<{ records: CheckedRecord[]; existing: Record<string, { name: string; account: string; last: string }> }> {
  const db = getDb();
  const [contacts, accounts] = await Promise.all([
    db.contact.findMany({ where: { deletedAt: null }, select: { id: true, firstName: true, lastName: true, email: true, linkedinUrl: true, accountId: true, title: true, account: { select: { name: true } } } }),
    db.account.findMany({ where: { deletedAt: null }, select: { id: true, name: true } }),
  ]);
  const X = buildIndexes(contacts.map((c) => ({ id: c.id, fn: c.firstName, ln: c.lastName, em: c.email, li: c.linkedinUrl, a: c.accountId })), accounts.map((a) => ({ id: a.id, n: a.name })));
  const accIds = new Set(accounts.map((a) => a.id)), accName = new Map(accounts.map((a) => [a.id, a.name]));
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const seen = new Map<string, number>(); const out: CheckedRecord[] = []; const used = new Set<string>();
  for (const r of records) {
    const res = resolveRecord(r, X, defAcc, (id) => accIds.has(id));
    const fk = fileKey(r, res.accId ? accName.get(res.accId) ?? "" : "");
    if (res.ok && !res.dup && seen.has(fk)) res.dup = { type: "doublon dans le fichier", row: seen.get(fk), infile: true };
    if (!seen.has(fk)) seen.set(fk, r.row);
    if (res.dup?.cid) used.add(res.dup.cid);
    out.push({ ...r, ...res, accName: res.accId ? accName.get(res.accId) ?? "" : r.acc });
  }
  const lastByContact = used.size ? await db.$queryRaw<{ contact_id: string; last: string }[]>`SELECT p.contact_id, to_char(max(i.date), 'YYYY-MM-DD') AS last FROM interaction_participants p JOIN interactions i ON i.id = p.interaction_id WHERE i.deleted_at IS NULL AND p.contact_id IN (${Prisma.join([...used])}) GROUP BY p.contact_id` : [];
  const lastMap = new Map(lastByContact.map((x) => [x.contact_id, x.last]));
  const existing: Record<string, { name: string; account: string; last: string }> = {};
  for (const id of used) { const c = byId.get(id); if (c) existing[id] = { name: `${c.firstName} ${c.lastName}`.trim(), account: c.account.name, last: lastMap.get(id) ?? "" }; }
  return { records: out, existing };
}

export type RunInput = { fileName: string; def: ImportDefaults; records: (CheckedRecord & { dupAct?: "merge" | "new" })[] };
export type RunResult = { id: string; nC: number; nM: number; nA: number; ev: string; evNew: boolean };
const MERGE_FIELDS: [keyof ImportRecord, string][] = [["fn", "firstName"], ["ln", "lastName"], ["ti", "title"], ["em", "email"], ["te", "phone"], ["t2", "phone2"], ["li", "linkedinUrl"], ["lo", "country"], ["ci", "city"], ["jc", "jobCategory"], ["cp", "campaign"]];
const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** Écriture en une transaction : contacts créés, existants complétés (champs vides + événements + notes), comptes « à qualifier » créés, ImportRun avec le détail des fusions pour l'annulation. */
export async function runImport(me: string, input: RunInput): Promise<RunResult> {
  const db = getDb(); const cfg = await getConfig(); const d = input.def;
  const impId = uid("imp-"); const now = new Date();
  const evName = d.evOn ? d.ev.trim() : "";
  const evExisting = evName ? cfg.events.find((e) => norm(e.id) === norm(evName) || norm(e.label) === norm(evName)) : null;
  const evId = evExisting ? evExisting.id : evName;
  let nC = 0, nM = 0, nA = 0; const merged: Record<string, Record<string, [unknown, unknown]>> = {};
  await db.$transaction(async (tx) => {
    if (evName && !evExisting) {
      await tx.event.create({ data: { id: evName, label: evName, legacyKey: evKey(evName), dateFrom: d.evDate ? new Date(d.evDate) : null, color: "s-green" } });
      await tx.valueList.upsert({ where: { kind_value: { kind: "ev", value: evName } }, create: { kind: "ev", value: evName, label: evName, color: "s-green" }, update: {} }).catch(() => {});
    }
    const evIds = new Set([...cfg.events.map((e) => e.id), ...(evName ? [evId] : [])]);
    const accounts = await tx.account.findMany({ where: { deletedAt: null }, select: { id: true, name: true } });
    const accByKey = new Map<string, string>(); for (const a of accounts) { const k = accKey(a.name); if (k && !accByKey.has(k)) accByKey.set(k, a.id); }
    const accNames = new Map(accounts.map((a) => [a.id, a.name])); const existingIds = new Set(accounts.map((a) => a.id));
    const newAcc = new Map<string, string>();
    for (const r of input.records) {
      const evs = (r.ev ?? []).filter((e) => evIds.has(e));
      if (r.dup?.cid && (r.dupAct ?? "merge") === "merge") {
        const c = await tx.contact.findFirst({ where: { id: r.dup.cid, deletedAt: null }, include: { contactEvents: { select: { eventId: true } } } });
        if (!c) continue;
        const f: Record<string, unknown> = {}; const det: Record<string, [unknown, unknown]> = {};
        const raw = c as unknown as Record<string, unknown>;
        for (const [k, col] of MERGE_FIELDS) { const v = r[k]; if (!raw[col] && v) { f[col] = v; det[col] = ["", v]; } }
        const have = new Set(c.contactEvents.map((e) => e.eventId)); const addEv = evs.filter((e) => !have.has(e));
        if (r.nt) { f.notes = [c.notes, r.nt].filter(Boolean).join("\n"); det.notes = [c.notes, f.notes]; }
        if (addEv.length) { await tx.contactEvent.createMany({ data: addEv.map((eventId) => ({ contactId: c.id, eventId })), skipDuplicates: true }); det.events = [[...have], [...have, ...addEv]]; }
        if (Object.keys(f).length) {
          if (f.firstName || f.lastName || f.email || f.title || f.city) f.searchText = norm([f.firstName ?? c.firstName, f.lastName ?? c.lastName, f.email ?? c.email, f.title ?? c.title, accNames.get(c.accountId), f.city ?? c.city].filter(Boolean).join(" "));
          await tx.contact.update({ where: { id: c.id }, data: { ...(f as Prisma.ContactUncheckedUpdateInput), version: { increment: 1 } } });
        }
        if (Object.keys(det).length) { merged[c.id] = det; await audit(tx, { userCode: me, entity: "contact", entityId: c.id, action: "import-merge", before: Object.fromEntries(Object.entries(det).map(([k, v]) => [k, v[0]])), after: Object.fromEntries(Object.entries(det).map(([k, v]) => [k, v[1]])), batchId: impId }); }
        nM++; continue;
      }
      let aid = r.accId && existingIds.has(r.accId) ? r.accId : null;
      if (!aid) {
        const name = (r.acc || "").trim(); if (!name) continue;
        const k = accKey(name) || norm(name);
        aid = accByKey.get(k) ?? newAcc.get(k) ?? null;
        if (!aid) {
          let id = norm(name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "compte";
          if (existingIds.has(id) || await tx.account.findUnique({ where: { id } })) id = `${id}-${Date.now().toString(36)}`;
          const region = d.region !== "auto" ? d.region : !r.lo || norm(r.lo) === "france" ? "France" : "EMEA";
          const a = await tx.account.create({ data: { id, name, region, country: r.lo || "", ownerCode: d.owner, status: "0. Unknown", isStub: true, importId: impId } });
          await audit(tx, { userCode: me, entity: "account", entityId: id, action: "create", after: a, batchId: impId });
          newAcc.set(k, id); accNames.set(id, name); existingIds.add(id); aid = id; nA++;
        }
      }
      const id = uid("n-");
      const c = await tx.contact.create({ data: { id, accountId: aid, firstName: r.fn, lastName: r.ln, title: r.ti, jobCategory: r.jc, status: r.st || "Pas adressé", email: r.em, phone: r.te, phone2: r.t2, linkedinUrl: r.li, approachChannel: r.ap, approachedBy: d.q, campaign: r.cp, country: r.lo, city: r.ci, notes: r.nt, importMeta: { importId: impId, importedAt: now.toISOString() }, searchText: norm([r.fn, r.ln, r.em, r.ti, accNames.get(aid), r.ci].filter(Boolean).join(" ")), contactEvents: { create: evs.map((eventId) => ({ eventId })) } } });
      await audit(tx, { userCode: me, entity: "contact", entityId: id, action: "create", after: c, batchId: impId });
      nC++;
    }
    await tx.importRun.create({ data: { id: impId, file: input.fileName.slice(0, 200), byCode: me, eventId: evName ? evId : "", eventCreated: !!(evName && !evExisting), accountsAdded: nA, contactsAdded: nC, merged: nM, mergeDetails: merged as Prisma.InputJsonValue, ranAt: now } });
  }, { timeout: 300_000 });
  return { id: impId, nC, nM, nA, ev: evName ? evId : "", evNew: !!(evName && !evExisting) };
}

/** Annulation d'un import : contacts créés supprimés, comptes créés sans autre contact supprimés, champs complétés restaurés s'ils n'ont pas bougé, événement créé retiré s'il n'est plus utilisé. */
export async function undoImport(me: string, id: string): Promise<{ contacts: number; accounts: number; restored: number }> {
  const db = getDb();
  const run = await db.importRun.findUnique({ where: { id } }); if (!run) throw new Error("Import introuvable");
  const details = (run.mergeDetails as Record<string, unknown>) ?? {};
  if (details.undoneAt) throw new Error("Import déjà annulé");
  let contacts = 0, accounts = 0, restored = 0;
  await db.$transaction(async (tx) => {
    const cts = await tx.contact.findMany({ where: { deletedAt: null, importMeta: { path: ["importId"], equals: id } }, select: { id: true, accountId: true } });
    for (const c of cts) { await tx.contact.update({ where: { id: c.id }, data: { deletedAt: new Date() } }); await tx.callListEntry.deleteMany({ where: { contactId: c.id } }); contacts++; }
    const accs = await tx.account.findMany({ where: { deletedAt: null, importId: id }, select: { id: true } });
    for (const a of accs) { const others = await tx.contact.count({ where: { accountId: a.id, deletedAt: null } }); if (others) continue; await tx.account.update({ where: { id: a.id }, data: { deletedAt: new Date() } }); accounts++; }
    const merged = (details.merged as Record<string, Record<string, [unknown, unknown]>> | undefined) ?? (details as Record<string, Record<string, [unknown, unknown]>>);
    for (const [cid, det] of Object.entries(merged)) {
      if (cid === "undoneAt" || cid === "undoBy" || !det || typeof det !== "object") continue;
      const c = await tx.contact.findFirst({ where: { id: cid, deletedAt: null }, include: { contactEvents: { select: { eventId: true } } } }); if (!c) continue;
      const raw = c as unknown as Record<string, unknown>; const f: Record<string, unknown> = {};
      for (const [k, pair] of Object.entries(det)) {
        if (!Array.isArray(pair)) continue; const [prev, nw] = pair;
        if (k === "events") { const cur = c.contactEvents.map((e) => e.eventId).sort(); if (JSON.stringify(cur) === JSON.stringify([...(nw as string[])].sort())) { const back = new Set(prev as string[]); await tx.contactEvent.deleteMany({ where: { contactId: cid, eventId: { in: cur.filter((e) => !back.has(e)) } } }); } continue; }
        if (String(raw[k] ?? "") === String(nw ?? "")) f[k] = prev;
      }
      if (Object.keys(f).length) { await tx.contact.update({ where: { id: cid }, data: { ...(f as Prisma.ContactUncheckedUpdateInput), version: { increment: 1 } } }); restored++; }
    }
    if (run.eventCreated && run.eventId && !(await tx.contactEvent.count({ where: { eventId: run.eventId, contact: { deletedAt: null } } }))) {
      await tx.contactEvent.deleteMany({ where: { eventId: run.eventId } }); await tx.accountEventTracking.deleteMany({ where: { eventId: run.eventId } }); await tx.eventAssignment.deleteMany({ where: { eventId: run.eventId } });
      await tx.valueList.deleteMany({ where: { kind: "ev", value: run.eventId } }); await tx.event.deleteMany({ where: { id: run.eventId } });
    }
    await tx.importRun.update({ where: { id }, data: { mergeDetails: { merged, undoneAt: new Date().toISOString(), undoBy: me } as Prisma.InputJsonValue } });
    await audit(tx, { userCode: me, entity: "import_run", entityId: id, action: "undo", after: { contacts, accounts, restored }, batchId: id });
  }, { timeout: 300_000 });
  return { contacts, accounts, restored };
}
