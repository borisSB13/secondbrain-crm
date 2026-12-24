"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { audit } from "@/lib/audit";
import { stopCampaignsForContact } from "@/lib/outreach/engine";
import { getMe } from "@/lib/me";
import { isoDateOrNull } from "@sbcrm/core";
import type { ActionResult } from "./contacts";

const Input = z.object({
  date: z.string().refine((s) => !!isoDateOrNull(s), "Date invalide"),
  type: z.string().min(1, "Type requis"),
  text: z.string().max(20000).default(""),
  notionUrl: z.string().trim().max(400).default("").refine((u) => !u || /^https:\/\/([a-z0-9-]+\.)?(notion\.so|notion\.site)\//i.test(u), "Lien Notion attendu (https://www.notion.so/…)"),
  callOutcome: z.string().trim().max(20).default(""),
  secondMeetingDate: z.string().trim().default(""),
  approved: z.boolean().default(false),
  contactId: z.string().min(1),
  participantIds: z.array(z.string()).default([]),
  authorCode: z.enum(["BL", "PM", ""]).default(""),
});

function parse(fd: FormData) {
  return Input.safeParse({
    date: fd.get("date"), type: fd.get("type"), text: fd.get("text") ?? "", notionUrl: fd.get("notionUrl") ?? "", callOutcome: fd.get("callOutcome") ?? "",
    secondMeetingDate: fd.get("secondMeetingDate") ?? "", approved: fd.get("approved") === "on", contactId: fd.get("contactId"), participantIds: fd.getAll("participantIds").map(String),
    authorCode: fd.get("authorCode") ?? "",
  });
}

async function revalidateFor(contactIds: string[], accountId: string) {
  revalidatePath("/contacts"); revalidatePath("/"); revalidatePath(`/comptes/${accountId}`);
  for (const c of contactIds) revalidatePath(`/contacts/${c}`);
}

export async function createInteraction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const me = await getMe();
  const p = parse(fd);
  if (!p.success) return { ok: false, error: p.error.issues.map((i) => i.message).join(", ") };
  const d = p.data; const db = getDb();
  const primary = await db.contact.findUnique({ where: { id: d.contactId }, select: { accountId: true } });
  if (!primary) return { ok: false, error: "Contact introuvable" };
  const others = [...new Set(d.participantIds.filter((x) => x && x !== d.contactId))];
  const id = `x-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  await db.$transaction(async (tx) => {
    const ix = await tx.interaction.create({ data: {
      id, accountId: primary.accountId, date: new Date(d.date), type: d.type, text: d.text, notionUrl: d.notionUrl, authorCode: d.authorCode || me,
      callOutcome: d.type === "Call" && d.callOutcome ? d.callOutcome : null, secondMeetingDate: isoDateOrNull(d.secondMeetingDate) ? new Date(d.secondMeetingDate) : null, approved: d.approved,
      participants: { create: [{ contactId: d.contactId, isPrimary: true }, ...others.map((contactId) => ({ contactId, isPrimary: false }))] },
    } });
    // un appel qui aboutit fait évoluer le statut du contact (règle de l'ancienne app)
    if (d.type === "Call" && d.callOutcome === "rdv") await tx.contact.updateMany({ where: { id: d.contactId, status: { notIn: ["RDV confirmé"] } }, data: { status: "Ok pour RDV" } });
    if (d.type === "Call" && d.callOutcome === "bad") { const c = await tx.contact.findUnique({ where: { id: d.contactId }, select: { phone: true, badPhones: true } }); if (c?.phone && !c.badPhones.includes(c.phone)) await tx.contact.update({ where: { id: d.contactId }, data: { badPhones: [...c.badPhones, c.phone] } }); }
    await audit(tx, { userCode: me, entity: "interaction", entityId: id, action: "create", after: { ...ix, participants: [d.contactId, ...others] } });
  });
  if (d.type === "RDV" || (d.type === "Call" && d.callOutcome === "rdv")) for (const cid of [d.contactId, ...others]) await stopCampaignsForContact(cid, "RDV pris").catch(() => {}); // Outreach
  await revalidateFor([d.contactId, ...others], primary.accountId);
  return { ok: true, id };
}

export async function updateInteraction(id: string, version: number, _prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const me = await getMe();
  const p = parse(fd);
  if (!p.success) return { ok: false, error: p.error.issues.map((i) => i.message).join(", ") };
  const d = p.data; const db = getDb();
  let accountId = "";
  const others = [...new Set(d.participantIds.filter((x) => x && x !== d.contactId))];
  try {
    await db.$transaction(async (tx) => {
      const before = await tx.interaction.findUnique({ where: { id }, include: { participants: true } });
      if (!before) throw new Error("Interaction introuvable");
      if (before.version !== version) throw new Error("Cette interaction a été modifiée entre-temps. Rechargez la page.");
      accountId = before.accountId;
      const after = await tx.interaction.update({ where: { id }, data: {
        date: new Date(d.date), type: d.type, text: d.text, notionUrl: d.notionUrl, callOutcome: d.type === "Call" && d.callOutcome ? d.callOutcome : null,
        secondMeetingDate: isoDateOrNull(d.secondMeetingDate) ? new Date(d.secondMeetingDate) : null, approved: d.approved, editedAt: new Date(), version: { increment: 1 },
        ...(d.authorCode ? { authorCode: d.authorCode } : {}),
        extra: { ...(before.extra as object), editedBy: me },
      } });
      await tx.interactionParticipant.deleteMany({ where: { interactionId: id } });
      await tx.interactionParticipant.createMany({ data: [{ interactionId: id, contactId: d.contactId, isPrimary: true }, ...others.map((contactId) => ({ interactionId: id, contactId, isPrimary: false }))] });
      await audit(tx, { userCode: me, entity: "interaction", entityId: id, action: "update", before, after: { ...after, participants: [d.contactId, ...others] } });
    });
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Erreur" }; }
  await revalidateFor([d.contactId, ...others], accountId);
  return { ok: true, id };
}

export async function deleteInteraction(id: string): Promise<ActionResult> {
  const me = await getMe();
  const db = getDb();
  const ix = await db.interaction.findUnique({ where: { id }, include: { participants: { select: { contactId: true } } } });
  if (!ix) return { ok: false, error: "Interaction introuvable" };
  await db.$transaction(async (tx) => {
    await tx.interaction.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(tx, { userCode: me, entity: "interaction", entityId: id, action: "delete", before: { deletedAt: null }, after: { deletedAt: new Date() } });
  });
  await revalidateFor(ix.participants.map((p) => p.contactId), ix.accountId);
  return { ok: true, id };
}
