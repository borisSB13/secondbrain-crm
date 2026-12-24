"use server";
import { z } from "zod";
import { touchIndex } from "@/lib/indexCache";
import { onCallOutcome } from "@/lib/outreach/engine";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getMe } from "@/lib/me";
import { callOutcomeEffects, isoDateOrNull, CALL_OUTCOMES, type CallOutcome } from "@sbcrm/core";
import { todayISO } from "@/lib/format";
import type { ActionResult } from "./contacts";

function revalidateCall(contactId: string, accountId?: string) {
  revalidatePath("/cold-call"); revalidatePath("/contacts"); revalidatePath(`/contacts/${contactId}`); revalidatePath("/");
  if (accountId) revalidatePath(`/comptes/${accountId}`);
}

/** Ajoute / retire un contact de la liste de cold call (la mienne par défaut). */
export async function toggleCallList(contactId: string, ownerCode?: string): Promise<ActionResult & { on?: boolean }> {
  const me = await getMe(); touchIndex(); const owner = ownerCode === "PM" || ownerCode === "BL" ? ownerCode : me;
  const db = getDb();
  const c = await db.contact.findFirst({ where: { id: contactId, deletedAt: null }, select: { accountId: true } });
  if (!c) return { ok: false, error: "Contact introuvable" };
  const cur = await db.callListEntry.findUnique({ where: { contactId_ownerCode: { contactId, ownerCode: owner } } });
  await db.$transaction(async (tx) => {
    if (cur) { await tx.callListEntry.delete({ where: { id: cur.id } }); await audit(tx, { userCode: me, entity: "call_list", entityId: `${contactId}|${owner}`, action: "delete", before: cur }); }
    else { const e = await tx.callListEntry.create({ data: { contactId, ownerCode: owner } }); await audit(tx, { userCode: me, entity: "call_list", entityId: `${contactId}|${owner}`, action: "create", after: e }); }
  });
  revalidateCall(contactId, c.accountId);
  return { ok: true, id: contactId, on: !cur };
}

/** Ajoute (on) ou retire (off) plusieurs contacts de ma liste d'appels (actions groupées de la liste des contacts). */
export async function setCallListMany(contactIds: string[], on: boolean): Promise<ActionResult & { n?: number }> {
  const me = await getMe(); touchIndex();
  const ids = [...new Set(contactIds)].slice(0, 500);
  if (!ids.length) return { ok: true, n: 0 };
  const db = getDb();
  const existing = await db.callListEntry.findMany({ where: { ownerCode: me, contactId: { in: ids } } });
  const have = new Set(existing.map((e) => e.contactId));
  let n = 0;
  await db.$transaction(async (tx) => {
    if (on) {
      const valid = await tx.contact.findMany({ where: { id: { in: ids.filter((id) => !have.has(id)) }, deletedAt: null }, select: { id: true } });
      for (const c of valid) { const e = await tx.callListEntry.create({ data: { contactId: c.id, ownerCode: me } }); await audit(tx, { userCode: me, entity: "call_list", entityId: `${c.id}|${me}`, action: "create", after: e }); n++; }
    } else {
      for (const e of existing) { await tx.callListEntry.delete({ where: { id: e.id } }); await audit(tx, { userCode: me, entity: "call_list", entityId: `${e.contactId}|${me}`, action: "delete", before: e }); n++; }
    }
  });
  revalidatePath("/contacts"); revalidatePath("/cold-call");
  return { ok: true, n };
}

/** Date de rappel ("" = retirer la date). */
export async function setCallback(contactId: string, ownerCode: string, date: string): Promise<ActionResult> {
  const me = await getMe(); touchIndex(); const owner = ownerCode === "PM" ? "PM" : "BL";
  if (date && !isoDateOrNull(date)) return { ok: false, error: "Date invalide" };
  const db = getDb();
  const cur = await db.callListEntry.findUnique({ where: { contactId_ownerCode: { contactId, ownerCode: owner } } });
  await db.$transaction(async (tx) => {
    const e = await tx.callListEntry.upsert({ where: { contactId_ownerCode: { contactId, ownerCode: owner } }, create: { contactId, ownerCode: owner, callbackDate: date ? new Date(date) : null }, update: { callbackDate: date ? new Date(date) : null } });
    await audit(tx, { userCode: me, entity: "call_list", entityId: `${contactId}|${owner}`, action: cur ? "update" : "create", before: cur ?? undefined, after: e });
  });
  revalidateCall(contactId);
  return { ok: true, id: contactId };
}

export async function removeFromCallList(contactId: string, ownerCode?: string): Promise<ActionResult> {
  const me = await getMe(); touchIndex(); const owner = ownerCode === "PM" || ownerCode === "BL" ? ownerCode : me;
  const db = getDb();
  const cur = await db.callListEntry.findUnique({ where: { contactId_ownerCode: { contactId, ownerCode: owner } } });
  if (cur) await db.$transaction(async (tx) => { await tx.callListEntry.delete({ where: { id: cur.id } }); await audit(tx, { userCode: me, entity: "call_list", entityId: `${contactId}|${owner}`, action: "delete", before: cur }); });
  revalidateCall(contactId);
  return { ok: true, id: contactId };
}

const Outcome = z.object({ contactId: z.string().min(1), outcome: z.enum(Object.keys(CALL_OUTCOMES) as [CallOutcome, ...CallOutcome[]]), note: z.string().max(5000).default(""), callbackDate: z.string().default("") });

/** Résultat d'un appel pendant la COLD CALL PARTY : met à jour statut, liste de rappel, numéros faux et logge l'interaction « Call ». */
export async function logCallOutcome(input: { contactId: string; outcome: string; note?: string; callbackDate?: string }): Promise<ActionResult & { message?: string }> {
  const p = Outcome.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues.map((i) => i.message).join(", ") };
  const me = await getMe(); touchIndex(); const db = getDb(); const today = todayISO();
  const c = await db.contact.findFirst({ where: { id: p.data.contactId, deletedAt: null } });
  if (!c) return { ok: false, error: "Contact introuvable" };
  const cur = await db.callListEntry.findUnique({ where: { contactId_ownerCode: { contactId: c.id, ownerCode: me } } });
  const fx = callOutcomeEffects({ outcome: p.data.outcome, today, contact: { status: c.status, phone: c.phone, phone2: c.phone2, badPhones: c.badPhones, approachChannel: c.approachChannel }, current: cur ? { callbackDate: cur.callbackDate?.toISOString().slice(0, 10) ?? null, note: cur.note } : null, callbackDate: p.data.callbackDate, note: p.data.note });
  if (fx.error) return { ok: false, error: fx.error };
  const ixId = `x-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  await db.$transaction(async (tx) => {
    const data: Record<string, unknown> = {};
    if (fx.status) data.status = fx.status; if (fx.approachChannel) data.approachChannel = fx.approachChannel;
    if (fx.badPhones) data.badPhones = fx.badPhones; if (fx.phone !== undefined) data.phone = fx.phone; if (fx.phone2 !== undefined) data.phone2 = fx.phone2;
    if (Object.keys(data).length) {
      await tx.contact.update({ where: { id: c.id }, data: { ...data, version: { increment: 1 } } });
      await audit(tx, { userCode: me, entity: "contact", entityId: c.id, action: "update", before: { status: c.status, approachChannel: c.approachChannel, badPhones: c.badPhones, phone: c.phone, phone2: c.phone2 }, after: data, batchId: ixId });
    }
    if (fx.list) await tx.callListEntry.upsert({ where: { contactId_ownerCode: { contactId: c.id, ownerCode: me } }, create: { contactId: c.id, ownerCode: me, callbackDate: fx.list.callbackDate ? new Date(fx.list.callbackDate) : null, note: fx.list.note }, update: { callbackDate: fx.list.callbackDate ? new Date(fx.list.callbackDate) : null, note: fx.list.note } });
    else if (cur) await tx.callListEntry.delete({ where: { id: cur.id } });
    await audit(tx, { userCode: me, entity: "call_list", entityId: `${c.id}|${me}`, action: fx.list ? "update" : "delete", before: cur ?? undefined, after: fx.list ?? undefined, batchId: ixId });
    const ix = await tx.interaction.create({ data: { id: ixId, accountId: c.accountId, date: new Date(today), type: "Call", text: fx.text, authorCode: me, callOutcome: p.data.outcome, source: "cold-call", participants: { create: [{ contactId: c.id, isPrimary: true }] } } });
    await audit(tx, { userCode: me, entity: "interaction", entityId: ix.id, action: "create", after: ix, batchId: ixId });
  });
  await onCallOutcome(c.id, me, p.data.outcome).catch(() => {}); // Outreach : abouti, RDV, pas intéressé → suite de la campaign
  revalidateCall(c.id, c.accountId);
  return { ok: true, id: ixId, message: `${c.firstName} ${c.lastName} · ${CALL_OUTCOMES[p.data.outcome].label}${fx.switchedToSecondary ? " · bascule sur le n° secondaire, reste en liste" : ""}` };
}

/** Ordre manuel (glisser-déposer) du groupe « à appeler » : ids dans l'ordre voulu. */
export async function reorderCallList(ownerCode: string, ids: string[]): Promise<ActionResult> {
  const me = await getMe(); touchIndex(); const owner = ownerCode === "PM" ? "PM" : "BL";
  if (!Array.isArray(ids) || ids.length > 2000 || ids.some((x) => typeof x !== "string")) return { ok: false, error: "Liste invalide" };
  const db = getDb();
  await db.$transaction(async (tx) => {
    for (let i = 0; i < ids.length; i++) await tx.callListEntry.updateMany({ where: { contactId: ids[i], ownerCode: owner }, data: { sortOrder: i + 1 } });
    await audit(tx, { userCode: me, entity: "call_list", entityId: owner, action: "reorder", after: { n: ids.length } });
  });
  revalidatePath("/cold-call");
  return { ok: true, id: owner };
}
