"use server";
import { z } from "zod";
import { touchIndex } from "@/lib/indexCache";
import { stopCampaignsForContact } from "@/lib/outreach/engine";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { audit, ConflictError } from "@/lib/audit";
import { getMe } from "@/lib/me";
import { norm } from "@sbcrm/core";

export type ActionResult = { ok: true; id?: string } | { ok: false; error: string };

const ContactInput = z.object({
  accountId: z.string().min(1, "Compte requis"),
  firstName: z.string().trim().max(120).default(""),
  lastName: z.string().trim().max(120).default(""),
  title: z.string().trim().max(200).default(""),
  email: z.string().trim().max(200).default(""),
  phone: z.string().trim().max(60).default(""),
  phone2: z.string().trim().max(60).default(""),
  linkedinUrl: z.string().trim().max(300).default(""),
  status: z.string().trim().max(60).default("Pas adressé"),
  approachChannel: z.string().trim().max(60).default(""),
  approachedBy: z.string().trim().max(4).default(""),
  jobCategory: z.string().trim().max(60).default(""),
  isKeyPeople: z.coerce.boolean().default(false),
  campaign: z.string().trim().max(120).default(""),
  country: z.string().trim().max(80).default(""),
  city: z.string().trim().max(80).default(""),
  cityCountry: z.string().trim().max(80).default(""),
  managerId: z.string().trim().max(60).default(""),
  notes: z.string().max(20000).default(""),
  events: z.array(z.string()).default([]),
});

function fromForm(fd: FormData) {
  const o: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) if (k !== "events") o[k] = v;
  o.isKeyPeople = fd.get("isKeyPeople") === "on" || fd.get("isKeyPeople") === "true";
  o.events = fd.getAll("events").map(String);
  return o;
}

async function searchTextFor(c: { firstName: string; lastName: string; email: string; title: string; city: string }, accountId: string) {
  const a = await getDb().account.findUnique({ where: { id: accountId }, select: { name: true } });
  return norm([c.firstName, c.lastName, c.email, c.title, a?.name, c.city].filter(Boolean).join(" "));
}

export async function createContact(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const me = await getMe(); touchIndex();
  const parsed = ContactInput.safeParse(fromForm(fd));
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => i.message).join(", ") };
  const { events, managerId, ...data } = parsed.data;
  if (!data.firstName && !data.lastName) return { ok: false, error: "Nom ou prénom requis" };
  const id = `n-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  await getDb().$transaction(async (tx) => {
    const c = await tx.contact.create({ data: { id, ...data, managerId: managerId || null, searchText: await searchTextFor(data, data.accountId), contactEvents: { create: events.map((eventId) => ({ eventId })) } } });
    await audit(tx, { userCode: me, entity: "contact", entityId: id, action: "create", after: c });
  });
  revalidatePath("/contacts"); revalidatePath(`/comptes/${data.accountId}`);
  return { ok: true, id };
}

export async function updateContact(id: string, version: number, _prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const me = await getMe(); touchIndex();
  const parsed = ContactInput.safeParse(fromForm(fd));
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => i.message).join(", ") };
  const { events, managerId, ...data } = parsed.data;
  try {
    await getDb().$transaction(async (tx) => {
      const before = await tx.contact.findUnique({ where: { id }, include: { contactEvents: { select: { eventId: true } } } });
      if (!before) throw new Error("Contact introuvable");
      if (before.version !== version) throw new ConflictError();
      const after = await tx.contact.update({ where: { id }, data: { ...data, managerId: managerId && managerId !== id ? managerId : null, searchText: await searchTextFor(data, data.accountId), version: { increment: 1 } } });
      const had = new Set(before.contactEvents.map((e) => e.eventId)); const want = new Set(events);
      const toDel = [...had].filter((e) => !want.has(e)); const toAdd = [...want].filter((e) => !had.has(e));
      if (toDel.length) await tx.contactEvent.deleteMany({ where: { contactId: id, eventId: { in: toDel } } });
      if (toAdd.length) await tx.contactEvent.createMany({ data: toAdd.map((eventId) => ({ contactId: id, eventId })) });
      await audit(tx, { userCode: me, entity: "contact", entityId: id, action: "update", before, after: { ...after, events } });
    });
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Erreur" }; }
  revalidatePath("/contacts"); revalidatePath(`/contacts/${id}`); revalidatePath(`/comptes/${data.accountId}`);
  return { ok: true, id };
}

export async function toggleKeyPeople(id: string): Promise<ActionResult> {
  const me = await getMe(); touchIndex();
  await getDb().$transaction(async (tx) => {
    const c = await tx.contact.findUnique({ where: { id }, select: { isKeyPeople: true, accountId: true } });
    if (!c) throw new Error("Contact introuvable");
    await tx.contact.update({ where: { id }, data: { isKeyPeople: !c.isKeyPeople, version: { increment: 1 } } });
    await audit(tx, { userCode: me, entity: "contact", entityId: id, action: "update", before: { isKeyPeople: c.isKeyPeople }, after: { isKeyPeople: !c.isKeyPeople } });
  });
  revalidatePath("/contacts"); revalidatePath(`/contacts/${id}`);
  return { ok: true, id };
}

/** Signale un numéro ou un email comme faux (ou annule le signalement). */
export async function flagBad(id: string, kind: "phone" | "email", value: string, flagged: boolean): Promise<ActionResult> {
  const me = await getMe(); touchIndex();
  await getDb().$transaction(async (tx) => {
    const c = await tx.contact.findUnique({ where: { id }, select: { badPhones: true, badEmails: true } });
    if (!c) throw new Error("Contact introuvable");
    const list = kind === "phone" ? c.badPhones : c.badEmails;
    const next = flagged ? [...new Set([...list, value.slice(0, 200)])] : list.filter((x) => x !== value);
    await tx.contact.update({ where: { id }, data: kind === "phone" ? { badPhones: next } : { badEmails: next } });
    await audit(tx, { userCode: me, entity: "contact", entityId: id, action: "update", before: { [kind]: list }, after: { [kind]: next } });
  });
  revalidatePath("/contacts"); revalidatePath(`/contacts/${id}`);
  return { ok: true, id };
}

export async function deleteContact(id: string): Promise<ActionResult> {
  const me = await getMe(); touchIndex();
  const c = await getDb().contact.update({ where: { id }, data: { deletedAt: new Date() } });
  await stopCampaignsForContact(id, "contact supprimé").catch(() => {});
  await getDb().auditLog.create({ data: { userCode: me, entity: "contact", entityId: id, action: "delete", before: { deletedAt: null }, after: { deletedAt: c.deletedAt } } });
  revalidatePath("/contacts"); revalidatePath(`/comptes/${c.accountId}`);
  redirect(`/comptes/${c.accountId}`);
}

/** Mise à jour inline d'un seul champ (statut, catégorie…). */
const SHEET_FIELDS = ["status", "jobCategory", "approachChannel", "approachedBy", "campaign", "firstName", "lastName", "title", "email", "phone", "phone2", "linkedinUrl", "country", "city", "notes"] as const;
export type SheetField = (typeof SHEET_FIELDS)[number];
const MAXLEN: Partial<Record<SheetField, number>> = { firstName: 120, lastName: 120, title: 200, email: 200, phone: 60, phone2: 60, linkedinUrl: 300, country: 80, city: 80, campaign: 120, notes: 20000, approachedBy: 4 };

/** Modification d'un champ depuis la liste ou le bandeau contact (recalcule le texte de recherche si besoin). */
export async function setContactField(id: string, field: SheetField, value: string): Promise<ActionResult> {
  if (!SHEET_FIELDS.includes(field)) return { ok: false, error: "Champ inconnu" };
  const me = await getMe(); touchIndex();
  const v = field === "notes" ? value.slice(0, 20000) : value.trim().slice(0, MAXLEN[field] ?? 60);
  if (field === "linkedinUrl" && v && !/^(https?:\/\/)?([a-z0-9-]+\.)?linkedin\.com\//i.test(v)) return { ok: false, error: "Lien LinkedIn attendu (linkedin.com/in/…)" };
  if (field === "email" && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { ok: false, error: "Email invalide" };
  let accountId = "";
  try {
    await getDb().$transaction(async (tx) => {
      const before = await tx.contact.findFirst({ where: { id, deletedAt: null }, select: { accountId: true, status: true, jobCategory: true, approachChannel: true, approachedBy: true, campaign: true, firstName: true, lastName: true, title: true, email: true, phone: true, phone2: true, linkedinUrl: true, country: true, city: true, notes: true } });
      if (!before) throw new Error("Contact introuvable");
      accountId = before.accountId;
      const data: Record<string, unknown> = { [field]: v, version: { increment: 1 } };
      if (["firstName", "lastName", "email", "title", "city"].includes(field)) data.searchText = await searchTextFor({ ...before, [field]: v }, before.accountId);
      await tx.contact.update({ where: { id }, data });
      await audit(tx, { userCode: me, entity: "contact", entityId: id, action: "update", before: { [field]: before[field] }, after: { [field]: v } });
    });
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Erreur" }; }
  if (field === "status" && ["RDV confirmé", "Ok pour RDV"].includes(v)) await stopCampaignsForContact(id, "RDV pris").catch(() => {}); // Outreach
  revalidatePath("/contacts"); revalidatePath(`/contacts/${id}`); if (accountId) revalidatePath(`/comptes/${accountId}`);
  return { ok: true, id };
}

/** Changement de statut groupé depuis la liste des contacts. */
export async function setStatusMany(contactIds: string[], status: string): Promise<ActionResult & { n?: number }> {
  const me = await getMe(); touchIndex();
  const ids = [...new Set(contactIds)].slice(0, 500); const st = status.trim().slice(0, 60);
  if (!ids.length || !st) return { ok: false, error: "Sélection ou statut vide" };
  let n = 0;
  await getDb().$transaction(async (tx) => {
    const rows = await tx.contact.findMany({ where: { id: { in: ids }, deletedAt: null, status: { not: st } }, select: { id: true, status: true } });
    for (const c of rows) {
      await tx.contact.update({ where: { id: c.id }, data: { status: st, version: { increment: 1 } } });
      await audit(tx, { userCode: me, entity: "contact", entityId: c.id, action: "update", before: { status: c.status }, after: { status: st } });
      if (["RDV confirmé", "Ok pour RDV"].includes(st)) await stopCampaignsForContact(c.id, "RDV pris").catch(() => {});
      n++;
    }
  });
  revalidatePath("/contacts");
  return { ok: true, n };
}

/** Coche / décoche un événement (salon) pour un contact. */
export async function toggleContactEvent(id: string, eventId: string, on: boolean): Promise<ActionResult> {
  const me = await getMe(); touchIndex();
  try {
    await getDb().$transaction(async (tx) => {
      const c = await tx.contact.findFirst({ where: { id, deletedAt: null }, select: { accountId: true } });
      if (!c) throw new Error("Contact introuvable");
      const ev = await tx.event.findUnique({ where: { id: eventId }, select: { id: true } });
      if (!ev) throw new Error("Événement introuvable");
      if (on) await tx.contactEvent.upsert({ where: { contactId_eventId: { contactId: id, eventId } }, create: { contactId: id, eventId }, update: {} });
      else await tx.contactEvent.deleteMany({ where: { contactId: id, eventId } });
      await audit(tx, { userCode: me, entity: "contact", entityId: id, action: "update", before: { event: eventId, on: !on }, after: { event: eventId, on } });
    });
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Erreur" }; }
  revalidatePath("/contacts"); revalidatePath(`/contacts/${id}`); revalidatePath("/events");
  return { ok: true, id };
}

/** Suppression logique depuis le bandeau (sans redirection). */
export async function deleteContactInline(id: string): Promise<ActionResult> {
  const me = await getMe(); touchIndex();
  const c = await getDb().contact.update({ where: { id }, data: { deletedAt: new Date() } });
  await stopCampaignsForContact(id, "contact supprimé").catch(() => {});
  await getDb().auditLog.create({ data: { userCode: me, entity: "contact", entityId: id, action: "delete", before: { deletedAt: null }, after: { deletedAt: c.deletedAt } } });
  revalidatePath("/contacts"); revalidatePath(`/comptes/${c.accountId}`); revalidatePath("/");
  return { ok: true, id: c.accountId };
}

/** Organigramme : « rapporte à » (manager du même compte, sans cycle) ; null = détacher. */
export async function setManager(id: string, managerId: string | null): Promise<ActionResult> {
  const me = await getMe(); touchIndex(); const db = getDb();
  const c = await db.contact.findFirst({ where: { id, deletedAt: null }, select: { accountId: true, managerId: true, firstName: true, lastName: true } });
  if (!c) return { ok: false, error: "Contact introuvable" };
  if (managerId) {
    if (managerId === id) return { ok: false, error: "Un contact ne peut pas être son propre responsable" };
    const m = await db.contact.findFirst({ where: { id: managerId, deletedAt: null }, select: { accountId: true } });
    if (!m || m.accountId !== c.accountId) return { ok: false, error: "Le manager doit être un contact du même compte" };
    // pas de cycle : on remonte la chaîne des responsables du futur manager
    let cur: string | null = managerId; let n = 0;
    while (cur && n++ < 50) { if (cur === id) return { ok: false, error: "Ce contact rapporte déjà (directement ou non) à cette personne" }; const up: { managerId: string | null } | null = await db.contact.findUnique({ where: { id: cur }, select: { managerId: true } }); cur = up?.managerId ?? null; }
  }
  await db.$transaction(async (tx) => {
    await tx.contact.update({ where: { id }, data: { managerId, version: { increment: 1 } } });
    await audit(tx, { userCode: me, entity: "contact", entityId: id, action: "update", before: { managerId: c.managerId }, after: { managerId } });
  });
  revalidatePath(`/comptes/${c.accountId}`); revalidatePath(`/contacts/${id}`);
  return { ok: true, id };
}
