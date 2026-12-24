"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { audit, ConflictError } from "@/lib/audit";
import { stopCampaignsForAccount } from "@/lib/outreach/engine";
import { getMe } from "@/lib/me";
import { norm, regionOf } from "@sbcrm/core";
import type { ActionResult } from "./contacts";

const Input = z.object({
  name: z.string().trim().min(1, "Nom requis").max(200),
  region: z.string().trim().max(80).default(""), country: z.string().trim().max(80).default(""), ownerCode: z.string().trim().max(4).default(""),
  isTarget: z.boolean().default(false), isQualified: z.boolean().default(false),
  employees: z.string().trim().default(""), fieldReps: z.string().trim().default(""), segment: z.string().trim().max(40).default(""),
  status: z.string().trim().max(60).default("0. Unknown"), industry: z.string().trim().max(80).default(""),
  crmInPlace: z.string().trim().max(80).default(""), nbaTool: z.string().trim().max(80).default(""), rfpTool: z.string().trim().max(80).default(""),
  voiceReporting: z.string().trim().max(80).default(""), marketingTool: z.string().trim().max(80).default(""), notes: z.string().max(20000).default(""),
});

function parse(fd: FormData) {
  const o: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) o[k] = v;
  o.isTarget = fd.get("isTarget") === "on"; o.isQualified = fd.get("isQualified") === "on";
  const p = Input.safeParse(o);
  if (!p.success) return { ok: false as const, error: p.error.issues.map((i) => i.message).join(", ") };
  const { employees, fieldReps, ...rest } = p.data;
  if (!rest.region) rest.region = regionOf(rest.country);
  const int = (s: string) => (/^\d+$/.test(s) ? parseInt(s, 10) : null);
  return { ok: true as const, data: { ...rest, employees: int(employees), fieldReps: int(fieldReps) } };
}

function slug(name: string) { return norm(name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "compte"; }

export async function createAccount(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const me = await getMe(); const p = parse(fd);
  if (!p.ok) return { ok: false, error: p.error };
  const db = getDb();
  let id = slug(p.data.name);
  if (await db.account.findUnique({ where: { id } })) id = `${id}-${Date.now().toString(36)}`;
  await db.$transaction(async (tx) => {
    const a = await tx.account.create({ data: { id, ...p.data } });
    await audit(tx, { userCode: me, entity: "account", entityId: id, action: "create", after: a });
  });
  revalidatePath("/comptes");
  return { ok: true, id };
}

export async function updateAccount(id: string, version: number, _prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const me = await getMe(); const p = parse(fd);
  if (!p.ok) return { ok: false, error: p.error };
  try {
    await getDb().$transaction(async (tx) => {
      const before = await tx.account.findUnique({ where: { id } });
      if (!before) throw new Error("Compte introuvable");
      if (before.version !== version) throw new ConflictError();
      const after = await tx.account.update({ where: { id }, data: { ...p.data, version: { increment: 1 } } });
      await audit(tx, { userCode: me, entity: "account", entityId: id, action: "update", before, after });
    });
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Erreur" }; }
  revalidatePath("/comptes"); revalidatePath(`/comptes/${id}`);
  return { ok: true, id };
}

export async function deleteAccount(id: string): Promise<ActionResult> {
  const me = await getMe(); const db = getDb();
  const n = await db.contact.count({ where: { accountId: id, deletedAt: null } });
  if (n > 0) return { ok: false, error: `Ce compte a encore ${n} contact(s). Déplacez-les ou supprimez-les d'abord.` };
  await db.$transaction(async (tx) => {
    await tx.account.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(tx, { userCode: me, entity: "account", entityId: id, action: "delete", before: { deletedAt: null }, after: { deletedAt: new Date() } });
  });
  revalidatePath("/comptes");
  redirect("/comptes");
}

export type InlineField = "status" | "ownerCode" | "isTarget" | "isQualified" | "industry" | "crmInPlace" | "nbaTool" | "rfpTool" | "employees"
  | "name" | "region" | "country" | "fieldReps" | "segment" | "voiceReporting" | "marketingTool" | "notes";
const INLINE: Record<InlineField, z.ZodType> = {
  status: z.string().trim().min(1).max(60), ownerCode: z.string().trim().max(4), isTarget: z.boolean(), isQualified: z.boolean(),
  industry: z.string().trim().max(80), crmInPlace: z.string().trim().max(80), nbaTool: z.string().trim().max(80), rfpTool: z.string().trim().max(80),
  employees: z.number().int().min(0).max(100_000_000).nullable(), fieldReps: z.number().int().min(0).max(10_000_000).nullable(),
  name: z.string().trim().min(1, "Nom requis").max(200), region: z.string().trim().max(80), country: z.string().trim().max(80), segment: z.string().trim().max(40),
  voiceReporting: z.string().trim().max(80), marketingTool: z.string().trim().max(80), notes: z.string().max(20000),
};

/** Édition d'un champ depuis la vue liste (statut, owner, cible, industrie, CRM, NBA, tender, employés). */
export async function setAccountField(id: string, field: InlineField, value: string | boolean | number | null): Promise<ActionResult> {
  const me = await getMe();
  const p = INLINE[field]?.safeParse(value);
  if (!p || !p.success) return { ok: false, error: "Valeur invalide" };
  const v = p.data as string | boolean | number | null;
  await getDb().$transaction(async (tx) => {
    const before = await tx.account.findUnique({ where: { id }, select: { [field]: true } });
    await tx.account.update({ where: { id }, data: { [field]: v, version: { increment: 1 } } });
    await audit(tx, { userCode: me, entity: "account", entityId: id, action: "update", before, after: { [field]: v } });
  });
  if (field === "status" && typeof v === "string" && /^(3\. Pipe|[45]\. Customer)$/.test(v)) await stopCampaignsForAccount(id, `compte en ${v}`).catch(() => {}); // Outreach
  revalidatePath("/comptes"); revalidatePath(`/comptes/${id}`);
  return { ok: true, id };
}

/** Suggestions IA : accepter (applique la valeur) ou rejeter (mémorisé dans suggestions_dismissed). */
export async function resolveSuggestion(id: string, field: string, value: string, accept: boolean): Promise<ActionResult> {
  const me = await getMe(); value = value.slice(0, 300);
  const map: Record<string, string> = { sa: "fieldReps", crm: "crmInPlace", nba: "nbaTool", rfp: "rfpTool", vr: "voiceReporting", mk: "marketingTool" };
  const col = map[field]; if (!col) return { ok: false, error: "Champ inconnu" };
  await getDb().$transaction(async (tx) => {
    const a = await tx.account.findUnique({ where: { id }, select: { suggestions: true, suggestionsDismissed: true } });
    if (!a) throw new Error("Compte introuvable");
    const sug = a.suggestions as { items?: { f: string; v: string }[] } | null;
    const items = (sug?.items ?? []).filter((it) => !(it.f === field && it.v === value));
    const data: Record<string, unknown> = { suggestions: sug ? { ...sug, items } : null, version: { increment: 1 } };
    if (accept) data[col] = col === "fieldReps" ? (/^\d+$/.test(value) ? parseInt(value, 10) : null) : value;
    else data.suggestionsDismissed = [...new Set([...a.suggestionsDismissed, `${field}|${norm(value)}`])];
    await tx.account.update({ where: { id }, data });
    await audit(tx, { userCode: me, entity: "account", entityId: id, action: accept ? "suggestion_accept" : "suggestion_reject", after: { field, value } });
  });
  revalidatePath(`/comptes/${id}`);
  return { ok: true, id };
}
