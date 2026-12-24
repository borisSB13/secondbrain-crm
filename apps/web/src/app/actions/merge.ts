"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { audit } from "@/lib/audit";
import { moveProspects } from "@/lib/outreach/engine";
import { getMe } from "@/lib/me";
import { getConfig } from "@/lib/config";
import { norm, nameKey, liKey, CT_MERGE_FIELDS, ACC_MERGE_FIELDS, mergeDefault, STATUS_RANK, type MergePick } from "@sbcrm/core";
import type { Prisma } from "@sbcrm/db";
import type { ActionResult } from "./contacts";

/** Admin › Doublons & fusions : fusion de deux contacts ou de deux comptes (règles de l'artefact cmExec / mrgExec). */
const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const bad = (error: string): ActionResult => ({ ok: false, error });
function revalAll() { for (const p of ["/admin", "/contacts", "/comptes", "/cold-call", "/events", "/pipeline"]) revalidatePath(p, "layout"); }
const asObj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const unionObj = (a: unknown, b: unknown) => ({ ...asObj(b), ...asObj(a) });

type Tx = Prisma.TransactionClient;

export type MergeContactView = { id: string; accountName: string; nix: number; fields: Record<string, string>; raw: Record<string, unknown>; events: string[] };

/** Les deux fiches à comparer (valeurs affichables + brutes). */
export async function contactsForMerge(aId: string, bId: string): Promise<{ ok: true; a: MergeContactView; b: MergeContactView; defaults: Record<string, MergePick> } | { ok: false; error: string }> {
  await getMe(); const db = getDb(); const cfg = await getConfig();
  const rows = await db.contact.findMany({ where: { id: { in: [aId, bId] }, deletedAt: null }, include: { account: { select: { name: true } }, contactEvents: { select: { eventId: true } }, _count: { select: { participations: true } } } });
  const A = rows.find((r) => r.id === aId), B = rows.find((r) => r.id === bId);
  if (!A || !B || aId === bId) return { ok: false, error: "Choisis deux contacts différents." };
  const lab = (k: string, v: string) => { const L = k === "status" ? cfg.ct : k === "jobCategory" ? cfg.jc : k === "approachChannel" ? cfg.ap : null; return L ? (L.find((x) => x.value === v)?.label ?? v) : v; };
  const view = (c: typeof A): MergeContactView => {
    const raw = c as unknown as Record<string, unknown>; const fields: Record<string, string> = {};
    for (const [k] of CT_MERGE_FIELDS) fields[k] = k === "accountId" ? c.account.name : k === "approachedBy" ? (cfg.users.find((u) => u.code === raw[k])?.name ?? String(raw[k] ?? "")) : lab(k, String(raw[k] ?? ""));
    return { id: c.id, accountName: c.account.name, nix: c._count.participations, fields, raw: Object.fromEntries(CT_MERGE_FIELDS.map(([k]) => [k, raw[k]])), events: c.contactEvents.map((e) => e.eventId) };
  };
  const a = view(A), b = view(B); const defaults: Record<string, MergePick> = {};
  for (const [k] of CT_MERGE_FIELDS) defaults[k] = mergeDefault(a.raw, b.raw, k, STATUS_RANK);
  return { ok: true, a, b, defaults };
}

/** Fusionne B (absorbé) dans A (conservé) : champs choisis, union des événements / listes d'appels / signalements, historique déplacé, B supprimé. */
async function mergeContactPair(tx: Tx, me: string, aId: string, bId: string, picks: Record<string, MergePick>, batchId: string): Promise<void> {
  const [A, B] = await Promise.all([tx.contact.findUnique({ where: { id: aId }, include: { contactEvents: true, callListEntries: true, participations: true } }), tx.contact.findUnique({ where: { id: bId }, include: { contactEvents: true, callListEntries: true, participations: true, eventPhotos: true } })]);
  if (!A || !B) throw new Error("Contact introuvable");
  const a = A as unknown as Record<string, unknown>, b = B as unknown as Record<string, unknown>;
  const f: Record<string, unknown> = {};
  for (const [k] of CT_MERGE_FIELDS) {
    if (String(a[k] ?? "") === String(b[k] ?? "")) continue;
    const ch = picks[k] ?? mergeDefault(a, b, k, STATUS_RANK);
    if (ch === "b") f[k] = b[k]; else if (ch === "both" && k === "notes") f.notes = [A.notes, B.notes].filter(Boolean).join("\n");
  }
  if ("city" in f) f.cityCountry = B.cityCountry; else if (!A.cityCountry && B.cityCountry && A.city === B.city) f.cityCountry = B.cityCountry;
  const tb = [...new Set([...A.badPhones, ...B.badPhones])]; if (tb.length !== A.badPhones.length) f.badPhones = tb;
  const eb = [...new Set([...A.badEmails, ...B.badEmails])]; if (eb.length !== A.badEmails.length) f.badEmails = eb;
  if (B.isKeyPeople && !A.isKeyPeople) f.isKeyPeople = true;
  if (!A.managerId && B.managerId && B.managerId !== aId) f.managerId = B.managerId;
  if (B.gmailMeta) f.gmailMeta = unionObj(A.gmailMeta, B.gmailMeta);
  if (B.enrichMeta) f.enrichMeta = unionObj(A.enrichMeta, B.enrichMeta);
  if (B.importMeta && !A.importMeta) f.importMeta = B.importMeta;
  if (f.accountId || f.firstName !== undefined || f.lastName !== undefined || f.email !== undefined || f.title !== undefined || f.city !== undefined) {
    const acc = await tx.account.findUnique({ where: { id: String(f.accountId ?? A.accountId) }, select: { name: true } });
    f.searchText = norm([f.firstName ?? A.firstName, f.lastName ?? A.lastName, f.email ?? A.email, f.title ?? A.title, acc?.name, f.city ?? A.city].filter(Boolean).join(" "));
  }
  // événements : union ; rencontre / follow up repris quand A n'en a pas
  const haveEv = new Map(A.contactEvents.map((e) => [e.eventId, e]));
  for (const e of B.contactEvents) {
    const cur = haveEv.get(e.eventId);
    if (!cur) await tx.contactEvent.create({ data: { contactId: aId, eventId: e.eventId, met: e.met ?? undefined, followup: e.followup ?? undefined } });
    else if ((!cur.met && e.met) || (!cur.followup && e.followup)) await tx.contactEvent.update({ where: { contactId_eventId: { contactId: aId, eventId: e.eventId } }, data: { met: cur.met ?? e.met ?? undefined, followup: cur.followup ?? e.followup ?? undefined } });
  }
  // listes d'appels
  const haveCl = new Set(A.callListEntries.map((c) => c.ownerCode));
  for (const c of B.callListEntries) if (!haveCl.has(c.ownerCode)) await tx.callListEntry.create({ data: { contactId: aId, ownerCode: c.ownerCode, callbackDate: c.callbackDate, note: c.note, sortOrder: c.sortOrder } });
  // historique : participations déplacées (fusionnées si A participe déjà)
  const haveIx = new Map(A.participations.map((p) => [p.interactionId, p]));
  for (const p of B.participations) {
    const cur = haveIx.get(p.interactionId);
    if (cur) { if (p.isPrimary && !cur.isPrimary) await tx.interactionParticipant.update({ where: { interactionId_contactId: { interactionId: p.interactionId, contactId: aId } }, data: { isPrimary: true } }); await tx.interactionParticipant.delete({ where: { interactionId_contactId: { interactionId: p.interactionId, contactId: bId } } }); }
    else await tx.interactionParticipant.update({ where: { interactionId_contactId: { interactionId: p.interactionId, contactId: bId } }, data: { contactId: aId } });
  }
  for (const ph of B.eventPhotos) { const has = await tx.eventPhoto.findUnique({ where: { contactId_eventId: { contactId: aId, eventId: ph.eventId } } }); if (has) await tx.eventPhoto.delete({ where: { id: ph.id } }); else await tx.eventPhoto.update({ where: { id: ph.id }, data: { contactId: aId } }); }
  await tx.contact.updateMany({ where: { managerId: bId }, data: { managerId: aId } });
  for (const n of await tx.notionNoteLink.findMany({ where: { contactIds: { has: bId } } })) await tx.notionNoteLink.update({ where: { id: n.id }, data: { contactIds: [...new Set(n.contactIds.map((x) => (x === bId ? aId : x)))] } });
  for (const g of await tx.granolaMeeting.findMany({ where: { contactIds: { has: bId } } })) await tx.granolaMeeting.update({ where: { id: g.id }, data: { contactIds: [...new Set(g.contactIds.map((x) => (x === bId ? aId : x)))] } });
  for (const ea of await tx.eventAssignment.findMany({ where: { contactIds: { has: bId } } })) await tx.eventAssignment.update({ where: { id: ea.id }, data: { contactIds: [...new Set(ea.contactIds.map((x) => (x === bId ? aId : x)))] } });
  await tx.callListEntry.deleteMany({ where: { contactId: bId } });
  await tx.contactEvent.deleteMany({ where: { contactId: bId } });
  await tx.contact.update({ where: { id: aId }, data: { ...(f as Prisma.ContactUncheckedUpdateInput), version: { increment: 1 } } });
  await tx.contact.update({ where: { id: bId }, data: { deletedAt: new Date(), extra: { ...asObj(B.extra), mergedInto: aId }, version: { increment: 1 } } });
  await audit(tx, { userCode: me, entity: "contact", entityId: aId, action: "merge", before: { kept: a, absorbed: b }, after: { fields: f, absorbed: bId }, batchId });
  await audit(tx, { userCode: me, entity: "contact", entityId: bId, action: "delete", before: { deletedAt: null }, after: { deletedAt: true, mergedInto: aId }, batchId });
}

export async function mergeContacts(keepId: string, otherId: string, picks: Record<string, MergePick>): Promise<ActionResult> {
  if (!keepId || !otherId || keepId === otherId) return bad("Choisis deux contacts différents.");
  const me = await getMe(); const db = getDb();
  try { await db.$transaction(async (tx) => { await mergeContactPair(tx, me, keepId, otherId, picks, uid("mrg-")); }, { timeout: 60_000 }); }
  catch (e) { return bad((e as Error).message); }
  await moveProspects(otherId, keepId).catch(() => {}); // Outreach : les campaigns suivent la fiche conservée
  revalAll(); return { ok: true, id: keepId };
}

/* ---------- Comptes ---------- */
export type MergeAccountView = { id: string; name: string; sub: string; nc: number; fields: Record<string, string>; raw: Record<string, unknown>; np: number };
export type ContactDupPair = { a: { id: string; name: string; title: string; email: string }; b: { id: string; name: string; title: string; email: string }; why: string };

/** Les deux comptes, et les doublons probables entre leurs contacts (email, LinkedIn, prénom + nom). */
export async function accountsForMerge(aId: string, bId: string): Promise<{ ok: true; a: MergeAccountView; b: MergeAccountView; defaults: Record<string, MergePick>; dups: ContactDupPair[] } | { ok: false; error: string }> {
  await getMe(); const db = getDb(); const cfg = await getConfig();
  const rows = await db.account.findMany({ where: { id: { in: [aId, bId] }, deletedAt: null }, include: { contacts: { where: { deletedAt: null }, select: { id: true, firstName: true, lastName: true, title: true, email: true, linkedinUrl: true } } } });
  const A = rows.find((r) => r.id === aId), B = rows.find((r) => r.id === bId);
  if (!A || !B || aId === bId) return { ok: false, error: "Choisissez deux comptes différents." };
  const rank: Record<string, number> = {}; cfg.acc.forEach((s, i) => (rank[s.value] = i));
  const view = (x: typeof A): MergeAccountView => {
    const raw = x as unknown as Record<string, unknown>; const fields: Record<string, string> = {};
    for (const [k] of ACC_MERGE_FIELDS) fields[k] = k === "status" ? (cfg.acc.find((s) => s.value === x.status)?.label ?? x.status) : k === "ownerCode" ? (cfg.users.find((u) => u.code === x.ownerCode)?.name ?? x.ownerCode) : k === "isTarget" ? (x.isTarget ? "Oui" : "") : raw[k] == null ? "" : String(raw[k]);
    return { id: x.id, name: x.name, sub: [x.region, x.country && x.country !== x.region ? x.country : "", cfg.users.find((u) => u.code === x.ownerCode)?.name ?? "", `${x.contacts.length} contacts`].filter(Boolean).join(" · "), nc: x.contacts.length, fields, raw: Object.fromEntries(ACC_MERGE_FIELDS.map(([k]) => [k, raw[k]])), np: (x.notionPages as unknown[]).length };
  };
  const a = view(A), b = view(B); const defaults: Record<string, MergePick> = {};
  for (const [k] of ACC_MERGE_FIELDS) defaults[k] = mergeDefault(a.raw, b.raw, k, rank);
  const em = new Map<string, typeof A.contacts[number]>(), li = new Map<string, typeof A.contacts[number]>(), na = new Map<string, typeof A.contacts[number]>();
  for (const c of A.contacts) { if (c.email) em.set(c.email.toLowerCase(), c); const l = liKey(c.linkedinUrl); if (l) li.set(l, c); const k = nameKey(c.firstName, c.lastName); if (k) na.set(k, c); }
  const dups: ContactDupPair[] = [];
  const short = (c: typeof A.contacts[number]) => ({ id: c.id, name: `${c.firstName} ${c.lastName}`.trim(), title: c.title, email: c.email });
  for (const c of B.contacts) {
    const hit = (c.email && em.get(c.email.toLowerCase()) && ["email", em.get(c.email.toLowerCase())!]) || (liKey(c.linkedinUrl) && li.get(liKey(c.linkedinUrl)) && ["LinkedIn", li.get(liKey(c.linkedinUrl))!]) || (nameKey(c.firstName, c.lastName) && na.get(nameKey(c.firstName, c.lastName)) && ["prénom + nom", na.get(nameKey(c.firstName, c.lastName))!]);
    if (hit) dups.push({ b: short(c), a: short(hit[1] as typeof A.contacts[number]), why: hit[0] as string });
  }
  return { ok: true, a, b, defaults, dups };
}

/** Fusionne le compte B dans A : champs choisis, pages Notion réunies, contacts / interactions / notes rattachés, doublons de contacts fusionnés (sauf « keep »), B supprimé. */
export async function mergeAccounts(keepId: string, otherId: string, picks: Record<string, MergePick>, dupActions: Record<string, "merge" | "keep">): Promise<ActionResult & { moved?: number; merged?: number }> {
  if (!keepId || !otherId || keepId === otherId) return bad("Choisissez deux comptes différents.");
  const me = await getMe(); const db = getDb(); const cfg = await getConfig();
  const pre = await accountsForMerge(keepId, otherId); if (!pre.ok) return pre;
  const rank: Record<string, number> = {}; cfg.acc.forEach((s, i) => (rank[s.value] = i));
  let moved = 0, merged = 0; const batchId = uid("mrg-");
  try {
    await db.$transaction(async (tx) => {
      const [A, B] = await Promise.all([tx.account.findUnique({ where: { id: keepId } }), tx.account.findUnique({ where: { id: otherId } })]);
      if (!A || !B) throw new Error("Compte introuvable");
      const a = A as unknown as Record<string, unknown>, b = B as unknown as Record<string, unknown>;
      const f: Record<string, unknown> = {};
      for (const [k] of ACC_MERGE_FIELDS) {
        if (String(a[k] ?? "") === String(b[k] ?? "")) continue;
        const ch = picks[k] ?? mergeDefault(a, b, k, rank);
        if (ch === "b") f[k] = b[k]; else if (ch === "both" && k === "notes") f.notes = [A.notes, B.notes].filter(Boolean).join(`\n\n— ${B.name} —\n`);
      }
      const key = (p: { url?: string }) => String(p.url ?? "").replace(/-/g, "").match(/[0-9a-f]{32}/i)?.[0]?.toLowerCase() ?? p.url;
      const np = [...(A.notionPages as { url?: string }[]), ...(B.notionPages as { url?: string }[])].filter((p, i, arr) => arr.findIndex((q) => key(q) === key(p)) === i);
      if (np.length !== (A.notionPages as unknown[]).length) { f.notionPages = np; f.notionNone = false; }
      if (B.isQualified && !A.isQualified) f.isQualified = true;
      if (Object.keys(f).length) await tx.account.update({ where: { id: keepId }, data: { ...(f as Prisma.AccountUncheckedUpdateInput), version: { increment: 1 } } });
      // doublons de contacts
      const mergedB = new Set<string>();
      for (const d of pre.dups) { if ((dupActions[d.b.id] ?? "merge") !== "merge") continue; await mergeContactPair(tx, me, d.a.id, d.b.id, {}, batchId); mergedB.add(d.b.id); merged++; }
      // contacts restants rattachés à A (texte de recherche recalculé)
      const rest = await tx.contact.findMany({ where: { accountId: otherId, deletedAt: null } });
      for (const c of rest) { if (mergedB.has(c.id)) continue; await tx.contact.update({ where: { id: c.id }, data: { accountId: keepId, searchText: norm([c.firstName, c.lastName, c.email, c.title, String(f.name ?? A.name), c.city].filter(Boolean).join(" ")), version: { increment: 1 } } }); moved++; }
      await tx.interaction.updateMany({ where: { accountId: otherId }, data: { accountId: keepId } });
      await tx.granolaMeeting.updateMany({ where: { accountId: otherId }, data: { accountId: keepId } });
      for (const n of await tx.notionNoteLink.findMany({ where: { accountId: otherId } })) { const has = await tx.notionNoteLink.findUnique({ where: { accountId_pageKey: { accountId: keepId, pageKey: n.pageKey } } }); if (has) await tx.notionNoteLink.delete({ where: { id: n.id } }); else await tx.notionNoteLink.update({ where: { id: n.id }, data: { accountId: keepId } }); }
      for (const t of await tx.accountEventTracking.findMany({ where: { accountId: otherId } })) { const has = await tx.accountEventTracking.findUnique({ where: { accountId_eventId: { accountId: keepId, eventId: t.eventId } } }); if (has) await tx.accountEventTracking.delete({ where: { accountId_eventId: { accountId: otherId, eventId: t.eventId } } }); else await tx.accountEventTracking.update({ where: { accountId_eventId: { accountId: otherId, eventId: t.eventId } }, data: { accountId: keepId } }); }
      await tx.account.update({ where: { id: otherId }, data: { deletedAt: new Date(), extra: { ...asObj(B.extra), mergedInto: keepId }, version: { increment: 1 } } });
      await audit(tx, { userCode: me, entity: "account", entityId: keepId, action: "merge", before: { kept: a, absorbed: b }, after: { fields: f, absorbed: otherId, moved, merged }, batchId });
      await audit(tx, { userCode: me, entity: "account", entityId: otherId, action: "delete", before: { deletedAt: null }, after: { deletedAt: true, mergedInto: keepId }, batchId });
    }, { timeout: 120_000 });
  } catch (e) { return bad((e as Error).message); }
  revalAll(); return { ok: true, id: keepId, moved, merged };
}

/** Doublons probables de contacts : même prénom et nom (fiches non supprimées). */
export async function probableContactDups(): Promise<{ id: string; name: string; account: string; title: string; email: string }[][]> {
  await getMe(); const db = getDb();
  const rows = await db.contact.findMany({ where: { deletedAt: null }, select: { id: true, firstName: true, lastName: true, title: true, email: true, account: { select: { name: true } } }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] });
  const g = new Map<string, typeof rows>();
  for (const c of rows) { const k = nameKey(c.firstName, c.lastName); if (k) (g.get(k) ?? g.set(k, []).get(k)!).push(c); }
  return [...g.values()].filter((x) => x.length > 1).map((x) => x.map((c) => ({ id: c.id, name: `${c.firstName} ${c.lastName}`.trim(), account: c.account.name, title: c.title, email: c.email })));
}
