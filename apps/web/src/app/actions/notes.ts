"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { noteContextPrompt, noteContextSchema, formatNoteContext } from "@sbcrm/ai";
import { isoDateOrNull, notePlain } from "@sbcrm/core";
import { getDb } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getMe } from "@/lib/me";
import { runAi, aiEnabled, aiErrorMessage } from "@/lib/ai";
import { noteContextInput } from "@/lib/ai/gather";

/**
 * Notes de RDV : une interaction « RDV » avec un titre, un corps Markdown et un brief IA.
 * La saisie est sauvegardée automatiquement dans `note_drafts` (une ligne par contact, utilisateur et note
 * modifiée) ; « Enregistrer » crée ou met à jour l'interaction et supprime le brouillon.
 */
export type NoteDraftData = { id: string; contactId: string; interactionId: string | null; title: string; date: string; participantIds: string[]; body: string; brief: string; withBrief: boolean; updatedAt: string };
export type NoteResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

const Draft = z.object({
  contactId: z.string().min(1),
  interactionId: z.string().nullable().default(null),
  title: z.string().max(300).default(""),
  date: z.string().refine((s) => !!isoDateOrNull(s), "Date invalide"),
  participantIds: z.array(z.string()).max(50).default([]),
  body: z.string().max(60000).default(""),
  brief: z.string().max(20000).default(""),
  withBrief: z.boolean().default(true),
});
export type NoteDraftInput = z.infer<typeof Draft>;

const draftId = (contactId: string, me: string, interactionId: string | null) => `${contactId}|${me}|${interactionId ?? "new"}`;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const toData = (d: { id: string; contactId: string; interactionId: string | null; title: string; date: Date; participantIds: string[]; body: string; brief: string; withBrief: boolean; updatedAt: Date }): NoteDraftData =>
  ({ id: d.id, contactId: d.contactId, interactionId: d.interactionId, title: d.title, date: iso(d.date), participantIds: d.participantIds, body: d.body, brief: d.brief, withBrief: d.withBrief, updatedAt: d.updatedAt.toISOString() });

async function revalidateFor(contactIds: string[], accountId: string) {
  revalidatePath("/contacts"); revalidatePath("/"); revalidatePath(`/comptes/${accountId}`);
  for (const c of contactIds) revalidatePath(`/contacts/${c}`);
}

/** Brouillons de l'utilisateur pour ce contact (nouvelle note, puis notes en cours de modification). */
export async function noteDrafts(contactId: string): Promise<NoteDraftData[]> {
  const me = await getMe();
  const rows = await getDb().noteDraft.findMany({ where: { contactId, userCode: me }, orderBy: { updatedAt: "desc" } });
  return rows.map(toData);
}

/** Sauvegarde automatique : crée ou remplace le brouillon. Renvoie l'horodatage serveur. */
export async function saveNoteDraft(input: NoteDraftInput): Promise<NoteResult<{ id: string; updatedAt: string }>> {
  const me = await getMe();
  const p = Draft.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues.map((i) => i.message).join(", ") };
  const d = p.data; const db = getDb();
  const c = await db.contact.findUnique({ where: { id: d.contactId }, select: { accountId: true } });
  if (!c) return { ok: false, error: "Contact introuvable" };
  const id = draftId(d.contactId, me, d.interactionId);
  const data = { contactId: d.contactId, accountId: c.accountId, userCode: me, interactionId: d.interactionId, title: d.title, date: new Date(d.date), participantIds: [...new Set(d.participantIds.filter((x) => x && x !== d.contactId))], body: d.body, brief: d.brief, withBrief: d.withBrief };
  const row = await db.noteDraft.upsert({ where: { id }, create: { id, ...data }, update: data });
  return { ok: true, data: { id: row.id, updatedAt: row.updatedAt.toISOString() } };
}

export async function discardNoteDraft(contactId: string, interactionId: string | null): Promise<NoteResult> {
  const me = await getMe();
  await getDb().noteDraft.deleteMany({ where: { id: draftId(contactId, me, interactionId) } });
  return { ok: true, data: undefined };
}

/** Enregistre la note : crée l'interaction RDV (ou met à jour la note existante) et supprime le brouillon. */
export async function publishNote(input: NoteDraftInput): Promise<NoteResult<{ id: string }>> {
  const me = await getMe();
  const p = Draft.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues.map((i) => i.message).join(", ") };
  const d = p.data; const db = getDb();
  if (!d.title.trim() && !d.body.trim()) return { ok: false, error: "La note est vide : ajoutez un titre ou un contenu." };
  const primary = await db.contact.findUnique({ where: { id: d.contactId }, select: { accountId: true } });
  if (!primary) return { ok: false, error: "Contact introuvable" };
  const others = [...new Set(d.participantIds.filter((x) => x && x !== d.contactId))];
  const title = d.title.trim() || notePlain(d.body, 80) || "Note de RDV";
  const brief = d.withBrief ? d.brief : "";
  const text = title; // résumé court affiché dans les listes et les prompts
  let id = d.interactionId ?? "";
  try {
    await db.$transaction(async (tx) => {
      if (d.interactionId) {
        const before = await tx.interaction.findUnique({ where: { id: d.interactionId }, include: { participants: true } });
        if (!before || before.deletedAt) throw new Error("Note introuvable");
        const after = await tx.interaction.update({ where: { id: d.interactionId }, data: { date: new Date(d.date), title, body: d.body, brief, text, editedAt: new Date(), version: { increment: 1 }, extra: { ...(before.extra as object), editedBy: me } } });
        await tx.interactionParticipant.deleteMany({ where: { interactionId: d.interactionId } });
        await tx.interactionParticipant.createMany({ data: [{ interactionId: d.interactionId, contactId: d.contactId, isPrimary: true }, ...others.map((contactId) => ({ interactionId: d.interactionId!, contactId, isPrimary: false }))] });
        await audit(tx, { userCode: me, entity: "interaction", entityId: d.interactionId, action: "update", before, after: { ...after, participants: [d.contactId, ...others] } });
      } else {
        id = `x-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
        const ix = await tx.interaction.create({ data: {
          id, accountId: primary.accountId, date: new Date(d.date), type: "RDV", title, body: d.body, brief, text, authorCode: me,
          participants: { create: [{ contactId: d.contactId, isPrimary: true }, ...others.map((contactId) => ({ contactId, isPrimary: false }))] },
        } });
        await audit(tx, { userCode: me, entity: "interaction", entityId: id, action: "create", after: { ...ix, participants: [d.contactId, ...others] } });
      }
      await tx.noteDraft.deleteMany({ where: { id: draftId(d.contactId, me, d.interactionId) } });
    });
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Erreur" }; }
  await revalidateFor([d.contactId, ...others], primary.accountId);
  return { ok: true, data: { id } };
}

/**
 * « Granola » dans l'éditeur : la note est enregistrée tout de suite (créée si besoin, titre par défaut) et marquée
 * `extra.granolaAwait` ; la synchro Granola rattachera automatiquement le résumé de la réunion à cette note
 * (voir lib/admin/granola.ts, awaitingNote). Renvoie l'id de l'interaction pour continuer la saisie dessus.
 */
export async function startGranolaNote(input: NoteDraftInput, contactName: string): Promise<NoteResult<{ id: string }>> {
  const me = await getMe();
  const p = Draft.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues.map((i) => i.message).join(", ") };
  const d = p.data; const db = getDb();
  const title = d.title.trim() || `RDV avec ${contactName}`.slice(0, 300);
  const r = await publishNote({ ...d, title });
  if (!r.ok) return r;
  const ix = await db.interaction.findUnique({ where: { id: r.data.id }, select: { extra: true } });
  await db.interaction.update({ where: { id: r.data.id }, data: { extra: { ...((ix?.extra as object) ?? {}), granolaAwait: { by: me, at: new Date().toISOString() } } } });
  return { ok: true, data: { id: r.data.id } };
}

/** Coche / décoche une tâche dans le corps d'une note déjà enregistrée. */
export async function setNoteBody(interactionId: string, body: string): Promise<NoteResult> {
  const me = await getMe(); const db = getDb();
  const ix = await db.interaction.findUnique({ where: { id: interactionId }, include: { participants: { select: { contactId: true } } } });
  if (!ix || ix.deletedAt) return { ok: false, error: "Note introuvable" };
  if (body.length > 60000) return { ok: false, error: "Note trop longue" };
  await db.$transaction(async (tx) => {
    await tx.interaction.update({ where: { id: interactionId }, data: { body, editedAt: new Date(), version: { increment: 1 }, extra: { ...(ix.extra as object), editedBy: me } } });
    await audit(tx, { userCode: me, entity: "interaction", entityId: interactionId, action: "update", before: { body: ix.body }, after: { body } });
  });
  await revalidateFor(ix.participants.map((p) => p.contactId), ix.accountId);
  return { ok: true, data: undefined };
}

/** Brief « Contexte » (usage IA n° 4) : dernières conversations, compte, organigramme autour des participants. Markdown. */
export async function noteBrief(contactId: string, participantIds: string[], date: string): Promise<NoteResult<string>> {
  await getMe();
  if (!aiEnabled()) return { ok: false, error: "IA désactivée : le brief n'est pas disponible." };
  const db = getDb();
  const c = await db.contact.findUnique({ where: { id: contactId }, select: { accountId: true } });
  if (!c) return { ok: false, error: "Contact introuvable" };
  const ids = [contactId, ...participantIds.filter((x) => x && x !== contactId)];
  const g = await noteContextInput(c.accountId, ids, "RDV", date);
  if (!g) return { ok: false, error: "Compte introuvable" };
  try {
    const { system, prompt } = noteContextPrompt(g.input);
    const r = await runAi({ feature: "note_context", system, prompt, schema: noteContextSchema, tier: "default" });
    const md = formatNoteContext(r.data, { people: g.people, date: new Date(date).toLocaleDateString("fr-FR") });
    return { ok: true, data: md || "### ✦ Brief IA\n\n_Aucune information fiable dans le CRM pour ce compte._" };
  } catch (e) { return { ok: false, error: aiErrorMessage(e) }; }
}
