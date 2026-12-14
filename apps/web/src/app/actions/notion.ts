"use server";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { getMe } from "@/lib/me";
import { notionReadAvailable } from "@/lib/notion/pages";
import { migState, runExtraction, requestStop, applyMigration, applySafe, extractOne, candidates, type ApplyInput } from "@/lib/admin/notionMigration";
import type { ActionResult } from "./contacts";

const PATHS = ["/admin/notion", "/contacts", "/comptes"];
const refresh = () => { for (const p of PATHS) revalidatePath(p, "layout"); };

/** Admin › Notes Notion : lance l'extraction en tâche de fond (après la réponse), reprenable. */
export async function startNotionExtraction(): Promise<ActionResult> {
  const me = await getMe();
  if (!notionReadAvailable()) return { ok: false, error: "NOTION_TOKEN manquant : ajoute le jeton d'intégration Notion dans les secrets GitHub puis redéploie." };
  const s = await migState(); if (s.running) return { ok: false, error: "Une extraction est déjà en cours." };
  if (!(await candidates()).length) return { ok: false, error: "Aucune nouvelle note Notion à extraire (le cache Notion des comptes est vide ou tout est déjà extrait)." };
  after(() => runExtraction(me));
  revalidatePath("/admin/notion"); return { ok: true };
}
export async function stopNotionExtraction(): Promise<ActionResult> { await getMe(); await requestStop(); revalidatePath("/admin/notion"); return { ok: true }; }

/** Relit une page (contenu en erreur ou modifié dans Notion) et refait le rapprochement. */
export async function reextractNotionNote(id: string): Promise<ActionResult> {
  await getMe(); const db = getDb();
  if (!notionReadAvailable()) return { ok: false, error: "NOTION_TOKEN manquant" };
  const m = await db.notionMigration.findUnique({ where: { id } }); if (!m || m.status === "done") return { ok: false, error: "Ligne introuvable ou déjà migrée" };
  const cache = ((await db.account.findUnique({ where: { id: m.accountId }, select: { notionNotesCache: true } }))?.notionNotesCache as { n?: { d?: string; t?: string; u?: string }[] } | null)?.n ?? [];
  const c = cache.find((n) => (n.u ?? "").toLowerCase().includes(id.slice(1)));
  const r = await extractOne({ pageKey: id, accountId: m.accountId, url: m.url, cacheDate: c?.d ?? "", cacheTitle: (c?.t ?? "").split("\n")[0] });
  revalidatePath("/admin/notion"); return r === "ok" ? { ok: true, id } : { ok: false, error: "Lecture Notion toujours en échec (voir la ligne)" };
}

/** Valide une ligne (avec les corrections de la personne) : crée / fusionne / met à jour la note, ou l'ignore. */
export async function applyNotionNote(id: string, input: ApplyInput): Promise<ActionResult> {
  const me = await getMe();
  const o: ApplyInput = {};
  if (typeof input.date === "string") o.date = input.date.slice(0, 10);
  if (typeof input.accountId === "string" && input.accountId) o.accountId = input.accountId;
  if (typeof input.title === "string") o.title = input.title.slice(0, 300);
  if (Array.isArray(input.contactIds)) o.contactIds = input.contactIds.filter((x) => typeof x === "string").slice(0, 50);
  if (["create", "merge", "update", "ignore"].includes(input.action ?? "")) o.action = input.action;
  if (input.targetIxId === null || typeof input.targetIxId === "string") o.targetIxId = input.targetIxId;
  try { const r = await applyMigration(me, id, o); refresh(); return { ok: true, id: r.interactionId ?? undefined }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}
export async function restoreNotionNote(id: string): Promise<ActionResult> {
  await getMe(); const db = getDb();
  const m = await db.notionMigration.findUnique({ where: { id } }); if (!m || m.status !== "ignored") return { ok: false, error: "Ligne introuvable" };
  await db.notionMigration.update({ where: { id }, data: { status: "pending", action: m.targetIxId ? "merge" : "create" } });
  revalidatePath("/admin/notion"); return { ok: true };
}
/** Valide d'un coup les lignes sûres (par lots de 100 ; l'appelant rappelle tant que `left` > 0). */
export async function applySafeNotionNotes(): Promise<{ done: number; failed: number; left: number }> {
  const me = await getMe(); const r = await applySafe(me, 100); refresh(); return r;
}
/** Contacts d'un compte pour le sélecteur de participants. */
export async function notionAccountContacts(accountId: string): Promise<{ id: string; name: string }[]> {
  await getMe();
  const rows = await getDb().contact.findMany({ where: { accountId, deletedAt: null }, orderBy: [{ lastName: "asc" }], select: { id: true, firstName: true, lastName: true } });
  return rows.map((c) => ({ id: c.id, name: `${c.firstName} ${c.lastName}`.trim() }));
}
/** Notes du compte à une date (pour changer la cible d'une fusion). */
export async function notionSameDayNotes(accountId: string, date: string): Promise<{ id: string; title: string }[]> {
  await getMe(); if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
  const rows = await getDb().interaction.findMany({ where: { accountId, deletedAt: null, date: new Date(date), type: { in: ["RDV", "Call"] } }, select: { id: true, title: true, text: true, type: true } });
  return rows.map((x) => ({ id: x.id, title: `${x.type} · ${x.title || x.text || "(sans titre)"}`.slice(0, 80) }));
}
