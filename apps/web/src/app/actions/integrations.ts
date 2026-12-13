"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getMe } from "@/lib/me";
import { gsyncSettings, saveGsyncSettings, newToken } from "@/lib/admin/gsync";
import { syncGranola, attachMeeting, appendToInteraction, type SyncReport } from "@/lib/admin/granola";
import { syncGmail, type GmailReport } from "@/lib/admin/gmail";
import { undoImport as undoImportRun } from "@/lib/admin/import";
import type { ActionResult } from "./contacts";

/** Admin › Google Contacts : (re)génère le jeton d'une personne (l'ancien script cesse de fonctionner). */
export async function regenerateGsyncToken(owner: string): Promise<ActionResult> {
  const me = await getMe(); if (!/^[A-Z]{2,4}$/.test(owner)) return { ok: false, error: "Utilisateur inconnu" };
  const s = await gsyncSettings(); s.tokens[owner] = newToken(); await saveGsyncSettings(s);
  await getDb().auditLog.create({ data: { userCode: me, entity: "app_setting", entityId: "gsync", action: "token", after: { owner } } });
  revalidatePath("/admin/google-contacts"); return { ok: true, id: owner };
}
export async function setGsyncOnRemove(v: string): Promise<ActionResult> {
  await getMe(); if (!["unlabel", "delete", "keep"].includes(v)) return { ok: false, error: "Valeur inconnue" };
  const s = await gsyncSettings(); s.onRemove = v as typeof s.onRemove; await saveGsyncSettings(s);
  revalidatePath("/admin/google-contacts"); return { ok: true };
}

/** Admin › Granola : synchronisation immédiate avec ma clé. */
export async function syncGranolaNow(): Promise<SyncReport> {
  const me = await getMe(); const r = await syncGranola(me);
  for (const p of ["/admin/granola", "/contacts", "/comptes"]) revalidatePath(p, "layout");
  return r;
}
/** Admin › Intégrations : scan Gmail immédiat de ma boîte. */
export async function syncGmailNow(): Promise<GmailReport> {
  const me = await getMe(); const r = await syncGmail(me);
  for (const p of ["/admin/integrations", "/contacts", "/comptes"]) revalidatePath(p, "layout");
  return r;
}
/** Réunion en attente ou proposée → RDV séparé sur le compte choisi (participants reconnus). */
export async function attachGranolaMeeting(id: string, accountId: string): Promise<ActionResult> {
  const me = await getMe(); const db = getDb();
  const a = await db.account.findFirst({ where: { id: accountId, deletedAt: null }, select: { id: true } }); if (!a) return { ok: false, error: "Choisis un compte" };
  try { const ix = await attachMeeting(me, id, accountId); for (const p of ["/admin/granola", "/contacts", `/comptes/${accountId}`]) revalidatePath(p, "layout"); return { ok: true, id: ix }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}
/** Proposition acceptée : le résumé Granola est ajouté à la note existante du même jour. */
export async function appendGranolaMeeting(id: string): Promise<ActionResult> {
  const me = await getMe(); const db = getDb();
  const m = await db.granolaMeeting.findUnique({ where: { id } }); if (!m || m.status !== "proposed") return { ok: false, error: "Proposition introuvable" };
  const ixId = (m.extra as { proposeIx?: string }).proposeIx ?? ""; if (!ixId) return { ok: false, error: "Note d'origine inconnue : crée un RDV séparé." };
  try { await appendToInteraction(me, id, ixId); for (const p of ["/admin/granola", "/contacts", `/comptes/${m.accountId}`]) revalidatePath(p, "layout"); return { ok: true, id: ixId }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}
export async function skipGranolaMeeting(id: string): Promise<ActionResult> {
  const me = await getMe(); const db = getDb();
  await db.$transaction(async (tx) => {
    await tx.granolaMeeting.update({ where: { id }, data: { status: "skipped", reason: "ignorée", processedAt: new Date() } });
    await audit(tx, { userCode: me, entity: "granola_meeting", entityId: id, action: "skip" });
  });
  revalidatePath("/admin/granola"); return { ok: true, id };
}

/** Admin › Import : annule un import (contacts et comptes créés supprimés, champs complétés restaurés). */
export async function undoImport(id: string): Promise<ActionResult & { contacts?: number; accounts?: number; restored?: number }> {
  const me = await getMe();
  try { const r = await undoImportRun(me, id); for (const p of ["/admin", "/contacts", "/comptes", "/events"]) revalidatePath(p, "layout"); return { ok: true, id, ...r }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}
