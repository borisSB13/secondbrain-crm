"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getMe } from "@/lib/me";
import { norm, isoDateOrNull, evKey } from "@sbcrm/core";
import type { Prisma } from "@sbcrm/db";
import type { ActionResult } from "./contacts";

/** Admin › Listes de valeurs (statuts contacts / comptes, catégories, canaux) et Événements. */
export type ListKind = "ct" | "acc" | "jc" | "ap";
const KINDS: ListKind[] = ["ct", "acc", "jc", "ap"];
const FIELD: Record<ListKind, { table: "contact" | "account"; col: string }> = { ct: { table: "contact", col: "status" }, acc: { table: "account", col: "status" }, jc: { table: "contact", col: "jobCategory" }, ap: { table: "contact", col: "approachChannel" } };
const PALETTE_KEYS = ["s-grey", "s-navy", "s-amber", "s-green", "s-solid", "s-red", "s-purple", "s-teal", "s-orange"];

function revalAll() { for (const p of ["/admin", "/contacts", "/comptes", "/cold-call", "/events", "/pipeline"]) revalidatePath(p, "layout"); }
const bad = (error: string): ActionResult => ({ ok: false, error });

/** Nombre d'usages d'une valeur (contacts ou comptes non supprimés). */
async function usage(kind: ListKind, value: string): Promise<number> {
  const f = FIELD[kind]; const db = getDb();
  return f.table === "contact" ? db.contact.count({ where: { deletedAt: null, [f.col]: value } }) : db.account.count({ where: { deletedAt: null, [f.col]: value } });
}
/** Remplace une valeur par une autre sur toutes les fiches, et mémorise l'alias (ancienne → nouvelle). */
async function replaceValue(tx: Prisma.TransactionClient, kind: ListKind, from: string, to: string): Promise<number> {
  const f = FIELD[kind];
  const r = f.table === "contact" ? await tx.contact.updateMany({ where: { deletedAt: null, [f.col]: from }, data: { [f.col]: to } }) : await tx.account.updateMany({ where: { deletedAt: null, [f.col]: from }, data: { [f.col]: to } });
  await tx.valueAlias.updateMany({ where: { kind, newValue: from }, data: { newValue: to } });
  if (to) await tx.valueAlias.upsert({ where: { kind_oldValue: { kind, oldValue: from } }, create: { kind, oldValue: from, newValue: to }, update: { newValue: to } });
  await tx.valueAlias.deleteMany({ where: { kind, oldValue: to } }).catch(() => {});
  return r.count;
}

export async function renameValue(kind: ListKind, value: string, label: string): Promise<ActionResult> {
  if (!KINDS.includes(kind)) return bad("Liste inconnue");
  const l = label.trim().slice(0, 80); if (!l) return bad("Le nom ne peut pas être vide");
  const me = await getMe(); const db = getDb();
  const it = await db.valueList.findUnique({ where: { kind_value: { kind, value } } }); if (!it) return bad("Valeur introuvable");
  const taken = (await db.valueList.findMany({ where: { kind, NOT: { value } } })).some((x) => norm(x.label || x.value) === norm(l) || norm(x.value) === norm(l));
  if (taken) return bad("Ce nom existe déjà");
  await db.$transaction(async (tx) => {
    await tx.valueList.update({ where: { id: it.id }, data: { label: l === value ? "" : l } });
    await audit(tx, { userCode: me, entity: "value_list", entityId: `${kind}:${value}`, action: "rename", before: { label: it.label }, after: { label: l } });
  });
  revalAll(); return { ok: true, id: value };
}

export async function setValueColor(kind: ListKind, value: string, color: string): Promise<ActionResult> {
  if (!KINDS.includes(kind) || !PALETTE_KEYS.includes(color)) return bad("Valeur invalide");
  const me = await getMe(); const db = getDb();
  const it = await db.valueList.findUnique({ where: { kind_value: { kind, value } } }); if (!it) return bad("Valeur introuvable");
  await db.$transaction(async (tx) => {
    await tx.valueList.update({ where: { id: it.id }, data: { color } });
    await audit(tx, { userCode: me, entity: "value_list", entityId: `${kind}:${value}`, action: "color", before: { color: it.color }, after: { color } });
  });
  revalAll(); return { ok: true, id: value };
}

/** Monte ou descend une valeur (l'ordre est celui des listes et des filtres). */
export async function moveValue(kind: ListKind, value: string, dir: -1 | 1): Promise<ActionResult> {
  if (!KINDS.includes(kind)) return bad("Liste inconnue");
  const me = await getMe(); const db = getDb();
  const L = await db.valueList.findMany({ where: { kind }, orderBy: [{ sort: "asc" }, { value: "asc" }] });
  const i = L.findIndex((x) => x.value === value), j = i + dir; if (i < 0 || j < 0 || j >= L.length) return { ok: true, id: value };
  const order = L.map((x) => x.id); [order[i], order[j]] = [order[j], order[i]];
  await db.$transaction(async (tx) => {
    for (let k = 0; k < order.length; k++) await tx.valueList.update({ where: { id: order[k] }, data: { sort: k } });
    await audit(tx, { userCode: me, entity: "value_list", entityId: `${kind}:${value}`, action: "move", after: { dir } });
  });
  revalAll(); return { ok: true, id: value };
}

export async function addValue(kind: ListKind, label: string, color: string): Promise<ActionResult> {
  if (!KINDS.includes(kind)) return bad("Liste inconnue");
  const l = label.trim().slice(0, 80); if (!l) return bad("Saisissez un nom");
  const me = await getMe(); const db = getDb();
  const L = await db.valueList.findMany({ where: { kind } });
  if (L.some((x) => norm(x.label || x.value) === norm(l) || norm(x.value) === norm(l))) return bad("Ce nom existe déjà");
  const aliased = await db.valueAlias.findUnique({ where: { kind_oldValue: { kind, oldValue: l } } });
  const value = aliased ? `${l} · ${Date.now().toString(36)}` : l;
  await db.$transaction(async (tx) => {
    const it = await tx.valueList.create({ data: { kind, value, label: value === l ? "" : l, color: PALETTE_KEYS.includes(color) ? color : "s-grey", sort: L.length } });
    await audit(tx, { userCode: me, entity: "value_list", entityId: `${kind}:${value}`, action: "create", after: it });
  });
  revalAll(); return { ok: true, id: value };
}

/** Supprime une valeur ; si elle est utilisée, les fiches passent sur `replacement` (vide = non renseigné, interdit pour les statuts). */
export async function deleteValue(kind: ListKind, value: string, replacement: string): Promise<ActionResult & { moved?: number }> {
  if (!KINDS.includes(kind)) return bad("Liste inconnue");
  const me = await getMe(); const db = getDb();
  const it = await db.valueList.findUnique({ where: { kind_value: { kind, value } } }); if (!it) return bad("Valeur introuvable");
  if (it.isSystem) return bad("Valeur système : renommable mais non supprimable");
  const n = await usage(kind, value);
  if (n && (kind === "ct" || kind === "acc") && !replacement) return bad("Indiquez le statut de remplacement");
  if (replacement && replacement !== value && !(await db.valueList.findUnique({ where: { kind_value: { kind, value: replacement } } }))) return bad("Valeur de remplacement inconnue");
  let moved = 0;
  await db.$transaction(async (tx) => {
    if (n) moved = await replaceValue(tx, kind, value, replacement);
    await tx.valueList.delete({ where: { id: it.id } });
    await audit(tx, { userCode: me, entity: "value_list", entityId: `${kind}:${value}`, action: "delete", before: it, after: { replacement, moved } });
  });
  revalAll(); return { ok: true, id: value, moved };
}

/** Fusionne plusieurs valeurs dans `into` : les fiches sont réallouées, les autres valeurs disparaissent. */
export async function mergeValues(kind: ListKind, values: string[], into: string): Promise<ActionResult & { moved?: number }> {
  if (!KINDS.includes(kind)) return bad("Liste inconnue");
  const ids = [...new Set(values)].filter((v) => v !== into); if (!ids.length || !values.includes(into)) return bad("Sélectionnez au moins deux valeurs");
  const me = await getMe(); const db = getDb();
  const L = await db.valueList.findMany({ where: { kind, value: { in: [...ids, into] } } });
  if (!L.some((x) => x.value === into)) return bad("Valeur conservée inconnue");
  const sys = L.filter((x) => x.isSystem && x.value !== into); if (sys.length) return bad("La valeur système est forcément conservée");
  let moved = 0;
  await db.$transaction(async (tx) => {
    for (const v of ids) { moved += await replaceValue(tx, kind, v, into); await tx.valueList.deleteMany({ where: { kind, value: v } }); }
    await audit(tx, { userCode: me, entity: "value_list", entityId: `${kind}:${into}`, action: "merge", before: { values: ids }, after: { into, moved } });
  });
  revalAll(); return { ok: true, id: into, moved };
}

/* ---------- Événements ---------- */
export async function renameEvent(id: string, label: string): Promise<ActionResult> {
  const l = label.trim().slice(0, 120); if (!l) return bad("Le nom ne peut pas être vide");
  const me = await getMe(); const db = getDb();
  const e = await db.event.findUnique({ where: { id } }); if (!e) return bad("Événement introuvable");
  if ((await db.event.findMany({ where: { NOT: { id } } })).some((x) => norm(x.label) === norm(l))) return bad("Ce nom existe déjà");
  await db.$transaction(async (tx) => {
    await tx.event.update({ where: { id }, data: { label: l } });
    await tx.valueList.updateMany({ where: { kind: "ev", value: id }, data: { label: l } });
    await audit(tx, { userCode: me, entity: "event", entityId: id, action: "rename", before: { label: e.label }, after: { label: l } });
  });
  revalAll(); return { ok: true, id };
}

export async function setEventColor(id: string, color: string): Promise<ActionResult> {
  if (!PALETTE_KEYS.includes(color)) return bad("Couleur inconnue");
  const me = await getMe(); const db = getDb();
  const e = await db.event.findUnique({ where: { id } }); if (!e) return bad("Événement introuvable");
  await db.$transaction(async (tx) => {
    await tx.event.update({ where: { id }, data: { color } });
    await tx.valueList.updateMany({ where: { kind: "ev", value: id }, data: { color } });
    await audit(tx, { userCode: me, entity: "event", entityId: id, action: "color", before: { color: e.color }, after: { color } });
  });
  revalAll(); return { ok: true, id };
}

export async function addEvent(label: string, color: string, dateFrom: string, dateTo: string): Promise<ActionResult> {
  const l = label.trim().slice(0, 120); if (!l) return bad("Saisissez un nom");
  if ((dateFrom && !isoDateOrNull(dateFrom)) || (dateTo && !isoDateOrNull(dateTo))) return bad("Date invalide");
  const me = await getMe(); const db = getDb();
  if ((await db.event.findMany()).some((x) => x.id === l || norm(x.label) === norm(l))) return bad("Cet événement existe déjà");
  await db.$transaction(async (tx) => {
    const e = await tx.event.create({ data: { id: l, label: l, legacyKey: evKey(l), dateFrom: dateFrom ? new Date(dateFrom) : null, dateTo: dateTo ? new Date(dateTo) : null, color: PALETTE_KEYS.includes(color) ? color : "s-green" } });
    await tx.valueList.upsert({ where: { kind_value: { kind: "ev", value: l } }, create: { kind: "ev", value: l, label: l, color: e.color }, update: {} }).catch(() => {});
    await audit(tx, { userCode: me, entity: "event", entityId: e.id, action: "create", after: e });
  });
  revalAll(); return { ok: true, id: l };
}

/** Supprime un événement ; les inscriptions passent sur `replacement` (vide = aucun événement). */
export async function deleteEvent(id: string, replacement: string): Promise<ActionResult & { moved?: number }> {
  const me = await getMe(); const db = getDb();
  const e = await db.event.findUnique({ where: { id } }); if (!e) return bad("Événement introuvable");
  if (replacement && !(await db.event.findUnique({ where: { id: replacement } }))) return bad("Événement de remplacement inconnu");
  let moved = 0;
  await db.$transaction(async (tx) => {
    if (replacement) {
      const have = new Set((await tx.contactEvent.findMany({ where: { eventId: replacement }, select: { contactId: true } })).map((x) => x.contactId));
      const rows = await tx.contactEvent.findMany({ where: { eventId: id } });
      for (const r of rows) { if (have.has(r.contactId)) continue; await tx.contactEvent.create({ data: { contactId: r.contactId, eventId: replacement, met: r.met ?? undefined, followup: r.followup ?? undefined } }); moved++; }
      await tx.valueAlias.upsert({ where: { kind_oldValue: { kind: "ev", oldValue: id } }, create: { kind: "ev", oldValue: id, newValue: replacement }, update: { newValue: replacement } });
    }
    await tx.contactEvent.deleteMany({ where: { eventId: id } });
    await tx.accountEventTracking.deleteMany({ where: { eventId: id } });
    await tx.eventPhoto.deleteMany({ where: { eventId: id } });
    await tx.eventAssignment.deleteMany({ where: { eventId: id } });
    await tx.valueList.deleteMany({ where: { kind: "ev", value: id } });
    await tx.event.delete({ where: { id } });
    await audit(tx, { userCode: me, entity: "event", entityId: id, action: "delete", before: e, after: { replacement, moved } });
  });
  revalAll(); return { ok: true, id, moved };
}
