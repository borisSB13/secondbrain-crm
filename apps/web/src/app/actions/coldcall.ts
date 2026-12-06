"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getMe } from "@/lib/me";
import { getCallSettings } from "@/lib/queries/coldcall";
import { callOutcomeEffects, isoDateOrNull, CALL_OUTCOMES, type CallOutcome } from "@sbcrm/core";
import { todayISO } from "@/lib/format";
import type { ActionResult } from "./contacts";

function revalidateCall(contactId: string, accountId?: string) {
  revalidatePath("/cold-call"); revalidatePath("/contacts"); revalidatePath(`/contacts/${contactId}`); revalidatePath("/");
  if (accountId) revalidatePath(`/comptes/${accountId}`);
}

/** Ajoute / retire un contact de la liste de cold call (la mienne par défaut). */
export async function toggleCallList(contactId: string, ownerCode?: string): Promise<ActionResult & { on?: boolean }> {
  const me = await getMe(); const owner = ownerCode === "PM" || ownerCode === "BL" ? ownerCode : me;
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

/** Date de rappel ("" = retirer la date). */
export async function setCallback(contactId: string, ownerCode: string, date: string): Promise<ActionResult> {
  const me = await getMe(); const owner = ownerCode === "PM" ? "PM" : "BL";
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
  const me = await getMe(); const owner = ownerCode === "PM" || ownerCode === "BL" ? ownerCode : me;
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
  const me = await getMe(); const db = getDb(); const today = todayISO();
  const [c, settings] = await Promise.all([db.contact.findFirst({ where: { id: p.data.contactId, deletedAt: null } }), getCallSettings()]);
  if (!c) return { ok: false, error: "Contact introuvable" };
  const cur = await db.callListEntry.findUnique({ where: { contactId_ownerCode: { contactId: c.id, ownerCode: me } } });
  const fx = callOutcomeEffects({ outcome: p.data.outcome, today, settings, contact: { status: c.status, phone: c.phone, phone2: c.phone2, badPhones: c.badPhones, approachChannel: c.approachChannel }, current: cur ? { callbackDate: cur.callbackDate?.toISOString().slice(0, 10) ?? null, note: cur.note } : null, callbackDate: p.data.callbackDate, note: p.data.note });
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
  revalidateCall(c.id, c.accountId);
  return { ok: true, id: ixId, message: `${c.firstName} ${c.lastName} · ${CALL_OUTCOMES[p.data.outcome].label}${fx.switchedToSecondary ? " · bascule sur le n° secondaire, reste en liste" : ""}` };
}

/** Réglages des délais de rappel (Admin › cold call). */
export async function saveCallSettings(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const me = await getMe();
  const n = (k: string) => { const v = Number(fd.get(k)); return Number.isInteger(v) && v >= 0 && v <= 60 ? v : null; };
  const nr = n("nr"), int = n("int");
  if (nr == null || int == null) return { ok: false, error: "Valeurs entre 0 et 60 jours" };
  const db = getDb();
  const before = await db.appSetting.findUnique({ where: { key: "call" } });
  await db.$transaction(async (tx) => {
    await tx.appSetting.upsert({ where: { key: "call" }, create: { key: "call", value: { nr, int } }, update: { value: { nr, int } } });
    await audit(tx, { userCode: me, entity: "app_setting", entityId: "call", action: "update", before: before?.value, after: { nr, int } });
  });
  revalidatePath("/cold-call"); revalidatePath("/admin");
  return { ok: true, id: "call" };
}
