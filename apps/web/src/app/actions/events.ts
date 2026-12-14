"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { Prisma } from "@sbcrm/db";
import { audit } from "@/lib/audit";
import { getMe } from "@/lib/me";
import { EVENT_OUTCOMES, STATUS_RANK, statusAfterEncounter, encounterText, isoDateOrNull, evKey, type EventOutcome, type Met, type Followup } from "@sbcrm/core";
import { todayISO } from "@/lib/format";
import { searchEventOthers as searchOthersQuery, type EvOther } from "@/lib/queries/events";
import type { ActionResult } from "./contacts";

const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const Outcome = z.enum(Object.keys(EVENT_OUTCOMES) as [EventOutcome, ...EventOutcome[]]);
function reval(eventId: string, contactId?: string, accountId?: string) {
  revalidatePath("/events"); revalidatePath("/contacts"); revalidatePath("/cold-call");
  if (contactId) revalidatePath(`/contacts/${contactId}`); if (accountId) revalidatePath(`/comptes/${accountId}`);
  void eventId;
}
async function eventLabel(eventId: string) { const e = await getDb().event.findUnique({ where: { id: eventId } }); if (!e) throw new Error("Évènement introuvable"); return e; }

const Encounter = z.object({ contactId: z.string().min(1), eventId: z.string().min(1), outcome: Outcome, note: z.string().max(5000).default(""), followup: z.boolean().default(false) });

/** Enregistre une rencontre sur le salon (evSave de crm.html) : met + follow up + inscription + statut + interaction « Événement ». */
export async function saveEncounter(input: z.input<typeof Encounter>): Promise<ActionResult & { message?: string }> {
  const p = Encounter.safeParse(input); if (!p.success) return { ok: false, error: "Données invalides" };
  const me = await getMe(); const db = getDb(); const { contactId, eventId, outcome, note, followup } = p.data;
  const [c, ev] = await Promise.all([db.contact.findFirst({ where: { id: contactId, deletedAt: null } }), eventLabel(eventId)]);
  if (!c) return { ok: false, error: "Contact introuvable" };
  const ce = await db.contactEvent.findUnique({ where: { contactId_eventId: { contactId, eventId } } });
  const ixId = uid("x-"); const now = Date.now();
  const met: Met = { by: me, at: now, oc: outcome, nt: note.trim(), ix: ixId };
  const fu: Followup | null = followup ? ((ce?.followup as Followup | null) ?? { by: me, at: now }) : null;
  const st = statusAfterEncounter(c.status, outcome, STATUS_RANK);
  await db.$transaction(async (tx) => {
    const row = await tx.contactEvent.upsert({ where: { contactId_eventId: { contactId, eventId } }, create: { contactId, eventId, met: met as object, followup: fu as object | undefined }, update: { met: met as object, followup: fu === null ? Prisma.DbNull : (fu as object) } });
    await audit(tx, { userCode: me, entity: "contact_event", entityId: `${contactId}|${eventId}`, action: ce ? "update" : "create", before: ce ?? undefined, after: row, batchId: ixId });
    if (st) { await tx.contact.update({ where: { id: contactId }, data: { status: st, version: { increment: 1 } } }); await audit(tx, { userCode: me, entity: "contact", entityId: contactId, action: "update", before: { status: c.status }, after: { status: st }, batchId: ixId }); }
    const ix = await tx.interaction.create({ data: { id: ixId, accountId: c.accountId, date: new Date(todayISO()), type: "Événement", text: encounterText(ev.label, outcome, note), authorCode: me, source: "event", participants: { create: [{ contactId, isPrimary: true }] } } });
    await audit(tx, { userCode: me, entity: "interaction", entityId: ix.id, action: "create", after: ix, batchId: ixId });
  });
  reval(eventId, contactId, c.accountId);
  return { ok: true, id: contactId, message: `${c.firstName} ${c.lastName} · ${EVENT_OUTCOMES[outcome]}${followup ? " · follow up à faire" : ""}` };
}

/** Modifie le résultat et la note d'une rencontre (evJrSave) ; l'interaction liée est mise à jour. */
export async function updateEncounter(input: { contactId: string; eventId: string; outcome: string; note: string }): Promise<ActionResult> {
  const p = z.object({ contactId: z.string(), eventId: z.string(), outcome: Outcome, note: z.string().max(5000) }).safeParse(input); if (!p.success) return { ok: false, error: "Données invalides" };
  const me = await getMe(); const db = getDb(); const { contactId, eventId, outcome, note } = p.data;
  const [ce, ev] = await Promise.all([db.contactEvent.findUnique({ where: { contactId_eventId: { contactId, eventId } } }), eventLabel(eventId)]);
  const m = ce?.met as Met | null; if (!ce || !m) return { ok: false, error: "Rencontre introuvable" };
  const pre = ev.label + " · ";
  const ix = (m.ix && await db.interaction.findFirst({ where: { id: m.ix, deletedAt: null } })) || await db.interaction.findFirst({ where: { type: "Événement", deletedAt: null, text: { startsWith: pre }, participants: { some: { contactId } } }, orderBy: { createdAt: "desc" } });
  const met: Met = { ...m, oc: outcome, nt: note.trim(), ed: Date.now(), edBy: me, ...(ix && !m.ix ? { ix: ix.id } : {}) };
  await db.$transaction(async (tx) => {
    await tx.contactEvent.update({ where: { contactId_eventId: { contactId, eventId } }, data: { met: met as object } });
    await audit(tx, { userCode: me, entity: "contact_event", entityId: `${contactId}|${eventId}`, action: "update", before: { met: m }, after: { met } });
    if (ix) { const text = encounterText(ev.label, outcome, note); await tx.interaction.update({ where: { id: ix.id }, data: { text, editedAt: new Date(), version: { increment: 1 } } }); await audit(tx, { userCode: me, entity: "interaction", entityId: ix.id, action: "update", before: { text: ix.text }, after: { text } }); }
  });
  reval(eventId, contactId); return { ok: true, id: contactId };
}

/** Retire la rencontre (et le follow up). L'interaction déjà loggée reste dans l'historique. */
export async function removeEncounter(contactId: string, eventId: string): Promise<ActionResult> {
  const me = await getMe(); const db = getDb();
  const ce = await db.contactEvent.findUnique({ where: { contactId_eventId: { contactId, eventId } } }); if (!ce) return { ok: true, id: contactId };
  await db.$transaction(async (tx) => {
    await tx.contactEvent.update({ where: { contactId_eventId: { contactId, eventId } }, data: { met: Prisma.DbNull, followup: Prisma.DbNull } });
    await audit(tx, { userCode: me, entity: "contact_event", entityId: `${contactId}|${eventId}`, action: "update", before: ce, after: { met: null, followup: null } });
  });
  reval(eventId, contactId); return { ok: true, id: contactId };
}

/** Follow up : à faire / retiré, fait / à refaire, RDV pris / annulé. */
export async function setFollowup(contactId: string, eventId: string, change: "toggle" | "done" | "undone" | "rdv" | "unrdv"): Promise<ActionResult> {
  const me = await getMe(); const db = getDb(); const now = Date.now();
  const ce = await db.contactEvent.findUnique({ where: { contactId_eventId: { contactId, eventId } } }); if (!ce) return { ok: false, error: "Contact non inscrit" };
  const f = ce.followup as Followup | null;
  let next: Followup | null;
  if (change === "toggle") next = f ? null : { by: me, at: now };
  else if (!f) return { ok: false, error: "Pas de follow up" };
  else if (change === "done") next = { ...f, done: true, doneAt: now, doneBy: me };
  else if (change === "undone") next = { ...f, done: false };
  else if (change === "rdv") next = { ...f, rdv: { at: now, by: me } };
  else next = { ...f, rdv: null };
  await db.$transaction(async (tx) => {
    await tx.contactEvent.update({ where: { contactId_eventId: { contactId, eventId } }, data: { followup: next === null ? Prisma.DbNull : (next as object) } });
    await audit(tx, { userCode: me, entity: "contact_event", entityId: `${contactId}|${eventId}`, action: "update", before: { followup: f }, after: { followup: next } });
  });
  reval(eventId, contactId); return { ok: true, id: contactId };
}

/** Ajoute un compte « présent » sur le salon (sans inscrit). */
export async function addAccountToEvent(accountId: string, eventId: string): Promise<ActionResult> {
  const me = await getMe(); const db = getDb();
  const a = await db.account.findFirst({ where: { id: accountId, deletedAt: null }, select: { id: true } }); if (!a) return { ok: false, error: "Compte introuvable" };
  await db.$transaction(async (tx) => {
    const row = await tx.accountEventTracking.upsert({ where: { accountId_eventId: { accountId, eventId } }, create: { accountId, eventId, addedManually: true, who: me, data: { at: Date.now(), by: me } }, update: { addedManually: true } });
    await audit(tx, { userCode: me, entity: "account_event_tracking", entityId: `${accountId}|${eventId}`, action: "upsert", after: row });
  });
  reval(eventId, undefined, accountId); return { ok: true, id: accountId };
}

const Quick = z.object({ accountId: z.string().min(1), eventId: z.string().min(1), firstName: z.string().trim().max(80).default(""), lastName: z.string().trim().max(80).default(""), title: z.string().trim().max(160).default(""), jobCategory: z.string().trim().max(40).default(""), email: z.string().trim().max(160).default("") });

/** Crée rapidement une personne rencontrée (evQuickPerson) et l'inscrit à l'évènement ; renvoie son id pour ouvrir la fiche de rencontre. */
export async function quickAddPerson(input: z.input<typeof Quick>): Promise<ActionResult> {
  const p = Quick.safeParse(input); if (!p.success) return { ok: false, error: "Données invalides" };
  const d = p.data; if (!d.firstName && !d.lastName && !d.email) return { ok: false, error: "Indiquez au moins un nom." };
  const me = await getMe(); const db = getDb();
  const a = await db.account.findFirst({ where: { id: d.accountId, deletedAt: null }, select: { country: true } }); if (!a) return { ok: false, error: "Compte introuvable" };
  const id = uid("n-");
  await db.$transaction(async (tx) => {
    const c = await tx.contact.create({ data: { id, accountId: d.accountId, firstName: d.firstName, lastName: d.lastName, title: d.title, jobCategory: d.jobCategory, email: d.email, status: "Pas adressé", approachChannel: "Events", approachedBy: me, country: a.country && a.country !== "EMEA" ? a.country : "", contactEvents: { create: [{ eventId: d.eventId }] } } });
    await audit(tx, { userCode: me, entity: "contact", entityId: id, action: "create", after: c });
  });
  reval(d.eventId, id, d.accountId); return { ok: true, id };
}

/** Dates de l'évènement (pill 📅 de l'écran Events). */
export async function setEventDates(eventId: string, dateFrom: string, dateTo: string): Promise<ActionResult> {
  if ((dateFrom && !isoDateOrNull(dateFrom)) || (dateTo && !isoDateOrNull(dateTo))) return { ok: false, error: "Date invalide" };
  const me = await getMe(); const db = getDb();
  const e = await db.event.findUnique({ where: { id: eventId } }); if (!e) return { ok: false, error: "Évènement introuvable" };
  await db.$transaction(async (tx) => {
    await tx.event.update({ where: { id: eventId }, data: { dateFrom: dateFrom ? new Date(dateFrom) : null, dateTo: dateTo ? new Date(dateTo) : null } });
    await audit(tx, { userCode: me, entity: "event", entityId: eventId, action: "update", before: { dateFrom: e.dateFrom, dateTo: e.dateTo }, after: { dateFrom, dateTo } });
  });
  revalidatePath("/events"); revalidatePath("/contacts"); return { ok: true, id: eventId };
}

/** Nouvel évènement (sinon dans Admin › Évènements). */
export async function createEvent(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const label = String(fd.get("label") ?? "").trim(), dateFrom = String(fd.get("dateFrom") ?? ""), dateTo = String(fd.get("dateTo") ?? ""), color = String(fd.get("color") ?? "");
  if (!label) return { ok: false, error: "Nom requis" };
  if ((dateFrom && !isoDateOrNull(dateFrom)) || (dateTo && !isoDateOrNull(dateTo))) return { ok: false, error: "Date invalide" };
  const me = await getMe(); const db = getDb();
  if (await db.event.findUnique({ where: { id: label } })) return { ok: false, error: "Cet évènement existe déjà" };
  await db.$transaction(async (tx) => {
    const e = await tx.event.create({ data: { id: label, label, legacyKey: evKey(label), dateFrom: dateFrom ? new Date(dateFrom) : null, dateTo: dateTo ? new Date(dateTo) : null, color } });
    await tx.valueList.upsert({ where: { kind_value: { kind: "ev", value: label } }, create: { id: `ev:${label}`, kind: "ev", value: label, label, color }, update: {} }).catch(() => {});
    await audit(tx, { userCode: me, entity: "event", entityId: e.id, action: "create", after: e });
  });
  revalidatePath("/events"); revalidatePath("/contacts"); return { ok: true, id: label };
}

/** Ajoute à ma liste de cold call les follow up à faire et les RDV / intéressés du salon (evfollowcall). */
export async function addFollowupsToCallList(eventId: string): Promise<ActionResult & { count?: number }> {
  const me = await getMe(); const db = getDb();
  const ces = await db.contactEvent.findMany({ where: { eventId, contact: { deletedAt: null } }, select: { contactId: true, met: true, followup: true } });
  const have = new Set((await db.callListEntry.findMany({ where: { ownerCode: me }, select: { contactId: true } })).map((e) => e.contactId));
  const ids = ces.filter((x) => { const m = x.met as Met | null, f = x.followup as Followup | null; return ((f && !f.done) || (m && (m.oc === "rdv" || m.oc === "int"))) && !have.has(x.contactId); }).map((x) => x.contactId);
  if (ids.length) await db.$transaction(async (tx) => {
    await tx.callListEntry.createMany({ data: ids.map((contactId) => ({ contactId, ownerCode: me })), skipDuplicates: true });
    await audit(tx, { userCode: me, entity: "call_list", entityId: eventId, action: "create", after: { contactIds: ids } });
  });
  reval(eventId); return { ok: true, id: eventId, count: ids.length };
}

/** Live › recherche parmi les contacts non inscrits des comptes présents (chargés à la demande, pas dans la page). */
export async function searchEventOthers(eventId: string, q: string): Promise<EvOther[]> {
  await getMe();
  return searchOthersQuery(eventId, String(q ?? "").slice(0, 80));
}
