"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { Prisma } from "@sbcrm/db";
import { audit } from "@/lib/audit";
import { getMe } from "@/lib/me";
import { touchIndex } from "@/lib/indexCache";
import { openCampaigns } from "@/lib/outreach/queries";
import { sanitizeSteps, sanitizeRules, criteriaLabel, normalizeOutreachSettings, stepLabel, type OutreachCriteria, type OutreachSettings, type OutreachAnchor, type OutreachStep } from "@sbcrm/core";
import { selectProspects, type Selection } from "@/lib/outreach/select";
import { outreachSettings, writeOutreachSettings, todayParis } from "@/lib/outreach/settings";
import { after } from "next/server";
import { outreachTick, stopProspect, stopCampaignsForContact, onReply, type TickResult } from "@/lib/outreach/engine";
import * as unipile from "@/lib/outreach/unipile";
import type { ActionResult } from "./contacts";

const ixId = () => `o-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const bump = (id?: string) => { revalidatePath("/outreach", "layout"); revalidatePath("/cold-call"); revalidatePath("/contacts"); if (id) revalidatePath(`/outreach/campaigns/${id}`); touchIndex(); };
const Anchor = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), label: z.string().max(80).default("") }).nullable();
type Log = { at: string; by: string; text: string };
const logEntry = (by: string, text: string): Log => ({ at: new Date().toISOString(), by, text });

/* ---------- Templates ---------- */
const TemplateInput = z.object({ id: z.string().optional(), name: z.string().trim().min(1, "Nom requis").max(120), purpose: z.string().max(2000).default(""), targets: z.string().max(1000).default(""), note: z.string().max(2000).default(""), anchor: Anchor.default(null), rules: z.unknown().optional(), steps: z.unknown() });
export async function saveTemplate(input: unknown): Promise<ActionResult> {
  const me = await getMe(); const p = TemplateInput.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues.map((i) => i.message).join(", ") };
  const steps = sanitizeSteps(p.data.steps); if (!steps.length) return { ok: false, error: "Au moins une étape" };
  const data = { name: p.data.name, purpose: p.data.purpose, targets: p.data.targets, note: p.data.note, anchor: p.data.anchor ? { ...p.data.anchor } : Prisma.JsonNull, rules: sanitizeRules(p.data.rules) as object, steps: steps as object[] };
  const db = getDb();
  let id = p.data.id ?? "";
  if (id) { const before = await db.outreachTemplate.findUnique({ where: { id } }); if (!before) return { ok: false, error: "Template introuvable" }; await db.outreachTemplate.update({ where: { id }, data }); await db.auditLog.create({ data: { userCode: me, entity: "outreach_template", entityId: id, action: "update", before: { name: before.name, steps: before.steps as object }, after: { name: data.name, steps: data.steps } } }); }
  else { const t = await db.outreachTemplate.create({ data: { ...data, createdBy: me } }); id = t.id; await db.auditLog.create({ data: { userCode: me, entity: "outreach_template", entityId: id, action: "create", after: { name: data.name } } }); }
  bump(); return { ok: true, id };
}
export async function duplicateTemplate(id: string): Promise<ActionResult> {
  const me = await getMe(); const db = getDb(); const t = await db.outreachTemplate.findUnique({ where: { id } }); if (!t) return { ok: false, error: "Template introuvable" };
  const n = await db.outreachTemplate.create({ data: { name: `${t.name} (copie)`, purpose: t.purpose, targets: t.targets, note: t.note, anchor: t.anchor ?? undefined, rules: t.rules as object, steps: t.steps as object[], createdBy: me } });
  await db.auditLog.create({ data: { userCode: me, entity: "outreach_template", entityId: n.id, action: "create", after: { name: n.name, from: id } } });
  bump(); return { ok: true, id: n.id };
}
export async function deleteTemplate(id: string): Promise<ActionResult> {
  const me = await getMe(); const db = getDb(); const t = await db.outreachTemplate.findUnique({ where: { id } }); if (!t) return { ok: false, error: "Template introuvable" };
  await db.outreachTemplate.update({ where: { id }, data: { active: false } });
  await db.auditLog.create({ data: { userCode: me, entity: "outreach_template", entityId: id, action: "delete", before: { name: t.name } } });
  bump(); return { ok: true };
}

/* ---------- Campaigns ---------- */
const Criteria = z.object({
  eventId: z.string().max(80).optional(), participation: z.enum(["all", "registered", "met", "notmet", "attended", "noshow"]).optional(),
  lastContact: z.enum(["any", "never", "never_or_months"]).optional(), months: z.number().int().min(1).max(60).optional(),
  accountIds: z.array(z.string()).max(500).optional(), countries: z.array(z.string()).max(100).optional(), accountStatuses: z.array(z.string()).max(20).optional(), industries: z.array(z.string()).max(50).optional(),
  keyPeople: z.boolean().optional(), jobCategories: z.array(z.string()).max(50).optional(), owners: z.array(z.string()).max(4).optional(), contactStatuses: z.array(z.string()).max(20).optional(),
  manualIds: z.array(z.string()).max(2000).optional(), excludedIds: z.array(z.string()).max(5000).optional(),
});
/** Aperçu de la sélection (nombre, liste, exclus d'office) pour l'écran Nouvelle campaign. */
export async function previewSelection(criteria: unknown, campaignId?: string): Promise<Selection & { error?: string }> {
  await getMe(); const p = Criteria.safeParse(criteria);
  if (!p.success) return { rows: [], excluded: [], total: 0, error: "Critères invalides" };
  return selectProspects(p.data as OutreachCriteria, { campaignId });
}
const NewCampaign = z.object({ templateId: z.string().min(1), sender: z.enum(["owner", "BL", "PM", "LO"]), name: z.string().trim().max(160).default(""), startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), criteria: Criteria });
/** Crée la campaign (copie du template) et ses prospects ; elle reste en brouillon jusqu'au lancement. */
export async function createCampaign(input: unknown): Promise<ActionResult> {
  const me = await getMe(); const p = NewCampaign.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues.map((i) => `${i.path.join(".")} : ${i.message}`).join(", ") };
  const db = getDb(); const t = await db.outreachTemplate.findUnique({ where: { id: p.data.templateId } }); if (!t) return { ok: false, error: "Template introuvable" };
  const crit = p.data.criteria as OutreachCriteria; const sel = await selectProspects(crit);
  if (!sel.rows.length) return { ok: false, error: "Aucun prospect dans la sélection" };
  const events = await db.event.findMany({ select: { id: true, label: true } }); const accs = crit.accountIds?.length ? await db.account.findMany({ where: { id: { in: crit.accountIds } }, select: { id: true, name: true } }) : [];
  const sourceLabel = criteriaLabel(crit, { event: (id) => events.find((e) => e.id === id)?.label ?? id, account: (id) => accs.find((a) => a.id === id)?.name ?? id });
  const anchor = (t.anchor as OutreachAnchor | null) ?? null; const base = anchor?.date ?? p.data.startDate;
  const name = p.data.name || `${t.name} · ${sourceLabel.replace(/^(Évènement|Comptes) : /, "").slice(0, 80)}`;
  const c = await db.outreachCampaign.create({ data: {
    name, templateId: t.id, templateName: t.name, sender: p.data.sender, purpose: t.purpose, targets: t.targets, anchor: anchor ? { ...anchor } : undefined, rules: t.rules as object, steps: t.steps as object[], status: "draft", startDate: new Date(p.data.startDate), criteria: crit as object, sourceLabel, dryRun: (await outreachSettings()).dryRun, createdBy: me,
    changeLog: [logEntry(me, `Campaign créée depuis « ${t.name} » · ${sel.rows.length} prospects`)] as object[],
    prospects: { create: sel.rows.map((r) => ({ contactId: r.id, ownerCode: r.ao || "BL", senderCode: p.data.sender === "owner" ? r.ao || "BL" : p.data.sender, baseDate: new Date(base), addedManually: r.manual })) },
  } });
  await db.auditLog.create({ data: { userCode: me, entity: "outreach_campaign", entityId: c.id, action: "create", after: { name, prospects: sel.rows.length, criteria: crit as object } } });
  bump(c.id); return { ok: true, id: c.id };
}
const CampaignEdit = z.object({ id: z.string().min(1), name: z.string().trim().min(1).max(160).optional(), steps: z.unknown().optional(), rules: z.unknown().optional(), anchor: Anchor.optional(), startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), sender: z.enum(["owner", "BL", "PM", "LO"]).optional(), dryRun: z.boolean().optional(), alsoTemplate: z.boolean().optional() });
/** Ajuste une campaign : avant lancement tout change ; en cours, seules les étapes pas encore enclenchées. */
export async function saveCampaign(input: unknown): Promise<ActionResult> {
  const me = await getMe(); const p = CampaignEdit.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues.map((i) => i.message).join(", ") };
  const db = getDb(); const c = await db.outreachCampaign.findUnique({ where: { id: p.data.id }, include: { prospects: { select: { state: true, step: true, id: true, baseDate: true } } } }); if (!c) return { ok: false, error: "Campaign introuvable" };
  const log: Log[] = [...((c.changeLog as Log[]) ?? [])]; const data: Record<string, unknown> = {};
  const running = c.status === "running" || c.status === "paused";
  if (p.data.steps !== undefined) {
    const next = sanitizeSteps(p.data.steps); const cur = sanitizeSteps(c.steps);
    if (running) {
      const locked = Math.max(0, ...c.prospects.filter((x) => ["active", "task", "paused"].includes(x.state)).map((x) => x.step + (x.state === "task" ? 1 : 0)));
      if (next.length < locked) return { ok: false, error: `Les ${locked} premières étapes sont enclenchées et ne peuvent pas être retirées` };
      for (let i = 0; i < locked; i++) next[i] = cur[i]; // étapes enclenchées verrouillées
    }
    if (!next.length) return { ok: false, error: "Au moins une étape" };
    data.steps = next as object[]; if (JSON.stringify(next) !== JSON.stringify(cur)) log.push(logEntry(me, running ? "Étapes à venir modifiées" : "Étapes ajustées avant lancement"));
  }
  if (p.data.rules !== undefined) data.rules = sanitizeRules(p.data.rules) as object;
  if (p.data.name && p.data.name !== c.name) { data.name = p.data.name; log.push(logEntry(me, `Renommée « ${p.data.name} »`)); }
  if (p.data.anchor !== undefined && !running) data.anchor = p.data.anchor ? { ...p.data.anchor } : Prisma.JsonNull;
  if (p.data.sender && !running) data.sender = p.data.sender;
  if (p.data.dryRun !== undefined) { data.dryRun = p.data.dryRun; log.push(logEntry(me, p.data.dryRun ? "Mode essai activé" : "Mode essai désactivé : envois réels")); }
  if (p.data.startDate && !running) { data.startDate = new Date(p.data.startDate); }
  data.changeLog = log as object[];
  await db.$transaction(async (tx) => {
    await tx.outreachCampaign.update({ where: { id: c.id }, data });
    if (!running) {
      const anchor = (p.data.anchor !== undefined ? p.data.anchor : (c.anchor as OutreachAnchor | null)); const base = anchor?.date ?? p.data.startDate ?? (c.startDate ? c.startDate.toISOString().slice(0, 10) : null);
      if (base) await tx.outreachProspect.updateMany({ where: { campaignId: c.id }, data: { baseDate: new Date(base), ...(p.data.sender ? { senderCode: p.data.sender === "owner" ? undefined : p.data.sender } : {}) } });
      if (p.data.sender === "owner") for (const pr of await tx.outreachProspect.findMany({ where: { campaignId: c.id }, select: { id: true, ownerCode: true } })) await tx.outreachProspect.update({ where: { id: pr.id }, data: { senderCode: pr.ownerCode } });
    }
    if (p.data.alsoTemplate && data.steps) await tx.outreachTemplate.create({ data: { name: `${c.templateName || c.name} (variante du ${new Date().toLocaleDateString("fr-FR")})`, purpose: c.purpose, targets: c.targets, anchor: (p.data.anchor !== undefined ? (p.data.anchor ? { ...p.data.anchor } : undefined) : c.anchor ?? undefined), rules: (data.rules as object) ?? (c.rules as object), steps: data.steps as object[], createdBy: me } });
  });
  bump(c.id); return { ok: true, id: c.id };
}
/** Lance une campaign (programmée si la date est à venir, sinon en cours tout de suite). */
export async function launchCampaign(id: string): Promise<ActionResult & { status?: string }> {
  try {
    const me = await getMe(); const db = getDb(); const c = await db.outreachCampaign.findUnique({ where: { id }, include: { _count: { select: { prospects: true } } } }); if (!c) return { ok: false, error: "Campaign introuvable" };
    if (c.status !== "draft") return { ok: false, error: `Campaign déjà lancée (${c.status})` }; if (!c._count.prospects) return { ok: false, error: "Aucun prospect dans la campaign" };
    if (!sanitizeSteps(c.steps).length) return { ok: false, error: "La campaign n'a aucune étape" };
    const today = todayParis(); const start = c.startDate ? c.startDate.toISOString().slice(0, 10) : today;
    const status = start > today ? "scheduled" : "running";
    await db.outreachCampaign.update({ where: { id }, data: { status, launchedAt: status === "running" ? new Date() : null, changeLog: [...((c.changeLog as Log[]) ?? []), logEntry(me, status === "running" ? `Lancée${c.dryRun ? " en mode essai" : ""}` : `Programmée pour le ${start.split("-").reverse().join("/")}${c.dryRun ? " (mode essai)" : ""}`)] as object[] } });
    await db.auditLog.create({ data: { userCode: me, entity: "outreach_campaign", entityId: id, action: "update", after: { status } } });
    // premier passage du moteur après la réponse (ne bloque pas le clic)
    if (status === "running") after(() => outreachTick().catch((e) => console.error("[outreach] passage après lancement :", (e as Error).message)));
    bump(id); return { ok: true, status };
  } catch (e) { console.error("[outreach] lancement :", e); return { ok: false, error: `Lancement impossible : ${(e as Error).message.slice(0, 200)}` }; }
}
export async function setCampaignStatus(id: string, status: "paused" | "running" | "done"): Promise<ActionResult> {
  const me = await getMe(); const db = getDb(); const c = await db.outreachCampaign.findUnique({ where: { id } }); if (!c) return { ok: false, error: "Campaign introuvable" };
  if (status === "running" && !["paused", "scheduled"].includes(c.status)) return { ok: false, error: "Cette campaign ne peut pas reprendre" };
  const text = status === "paused" ? "Mise en pause" : status === "running" ? "Reprise" : "Arrêtée";
  await db.outreachCampaign.update({ where: { id }, data: { status, changeLog: [...((c.changeLog as Log[]) ?? []), logEntry(me, text)] as object[] } });
  if (status === "done") for (const p of await db.outreachProspect.findMany({ where: { campaignId: id, state: { in: ["active", "task", "paused"] } }, select: { id: true, contactId: true } })) await stopProspect(p.id, "campaign arrêtée", p.contactId);
  await db.auditLog.create({ data: { userCode: me, entity: "outreach_campaign", entityId: id, action: "update", after: { status } } });
  bump(id); return { ok: true };
}
export async function deleteCampaign(id: string): Promise<ActionResult> {
  const me = await getMe(); const db = getDb(); const c = await db.outreachCampaign.findUnique({ where: { id } }); if (!c) return { ok: false, error: "Campaign introuvable" };
  if (c.status !== "draft") return { ok: false, error: "Seule une campaign en brouillon se supprime ; arrête-la sinon" };
  await db.outreachCampaign.delete({ where: { id } });
  await db.auditLog.create({ data: { userCode: me, entity: "outreach_campaign", entityId: id, action: "delete", before: { name: c.name } } });
  bump(); return { ok: true };
}
/** Ajoute des contacts à une campaign (brouillon ou en cours) : mêmes exclusions qu'à la création. */
export async function addProspects(campaignId: string, contactIds: string[]): Promise<ActionResult & { n?: number; skipped?: string[] }> {
  const me = await getMe(); const db = getDb(); const c = await db.outreachCampaign.findUnique({ where: { id: campaignId } }); if (!c) return { ok: false, error: "Campaign introuvable" };
  if (["done"].includes(c.status)) return { ok: false, error: "Campaign terminée" };
  const sel = await selectProspects({ manualIds: contactIds.slice(0, 500) }, { campaignId });
  const existing = new Set((await db.outreachProspect.findMany({ where: { campaignId }, select: { contactId: true } })).map((p) => p.contactId));
  const anchor = c.anchor as OutreachAnchor | null; const today = todayParis();
  const base = anchor?.date ?? (c.status === "draft" || c.status === "scheduled" ? (c.startDate ? c.startDate.toISOString().slice(0, 10) : today) : today);
  const rows = sel.rows.filter((r) => !existing.has(r.id));
  if (rows.length) await db.outreachProspect.createMany({ data: rows.map((r) => ({ campaignId, contactId: r.id, ownerCode: r.ao || "BL", senderCode: c.sender === "owner" ? r.ao || "BL" : c.sender, baseDate: new Date(base), addedManually: true })) });
  await db.outreachCampaign.update({ where: { id: campaignId }, data: { changeLog: [...((c.changeLog as Log[]) ?? []), logEntry(me, `${rows.length} prospect${rows.length > 1 ? "s" : ""} ajouté${rows.length > 1 ? "s" : ""} à la main`)] as object[] } });
  bump(campaignId); return { ok: true, n: rows.length, skipped: sel.excluded.map((e) => `${e.name} : ${e.reason}`) };
}
export async function removeProspect(prospectId: string): Promise<ActionResult> {
  const me = await getMe(); const p = await getDb().outreachProspect.findUnique({ where: { id: prospectId }, include: { campaign: { select: { status: true } } } }); if (!p) return { ok: false, error: "Prospect introuvable" };
  if (p.campaign.status === "draft") await getDb().outreachProspect.delete({ where: { id: prospectId } }); else await stopProspect(prospectId, `retiré par ${me}`, p.contactId, "removed");
  bump(p.campaignId); return { ok: true };
}
export async function shiftProspect(prospectId: string, days: number): Promise<ActionResult> {
  await getMe(); const n = Math.max(-60, Math.min(120, Math.round(days))); const db = getDb();
  const p = await db.outreachProspect.findUnique({ where: { id: prospectId } }); if (!p) return { ok: false, error: "Prospect introuvable" };
  await db.outreachProspect.update({ where: { id: prospectId }, data: { shiftDays: p.shiftDays + n } });
  // les envois planifiés non partis suivent le décalage
  const q = await db.outreachSend.findMany({ where: { prospectId, status: "queued" } });
  for (const s of q) await db.outreachSend.update({ where: { id: s.id }, data: { scheduledAt: new Date(s.scheduledAt.getTime() + n * 86400000) } });
  bump(p.campaignId); return { ok: true };
}
const Override = z.object({ prospectId: z.string().min(1), step: z.number().int().min(0).max(99), subject: z.string().max(300).default(""), body: z.string().max(20000).default("") });
/** Message réécrit pour un seul prospect (étape à venir). Un envoi déjà pris en charge par le moteur ne change plus. */
export async function setOverride(input: unknown): Promise<ActionResult & { locked?: boolean }> {
  const me = await getMe(); const p = Override.safeParse(input); if (!p.success) return { ok: false, error: "Message invalide" };
  const db = getDb(); const pr = await db.outreachProspect.findUnique({ where: { id: p.data.prospectId }, include: { sends: { where: { step: p.data.step } } } }); if (!pr) return { ok: false, error: "Prospect introuvable" };
  const send = pr.sends[0];
  if (send && send.status !== "queued") return { ok: false, error: "Cette étape est déjà partie ou prise en charge par le moteur : modification impossible", locked: true };
  if (p.data.step < pr.step) return { ok: false, error: "Étape passée : figée" };
  await db.outreachOverride.upsert({ where: { prospectId_step: { prospectId: pr.id, step: p.data.step } }, create: { prospectId: pr.id, step: p.data.step, subject: p.data.subject, body: p.data.body }, update: { subject: p.data.subject, body: p.data.body } });
  if (send) await db.outreachSend.update({ where: { id: send.id }, data: { subject: p.data.subject, body: p.data.body } });
  await db.auditLog.create({ data: { userCode: me, entity: "outreach_prospect", entityId: pr.id, action: "update", after: { step: p.data.step, override: true } } });
  bump(pr.campaignId); return { ok: true };
}
export async function resetOverride(prospectId: string, step: number): Promise<ActionResult> {
  await getMe(); const db = getDb(); const pr = await db.outreachProspect.findUnique({ where: { id: prospectId }, include: { campaign: true, sends: { where: { step } } } }); if (!pr) return { ok: false, error: "Prospect introuvable" };
  await db.outreachOverride.deleteMany({ where: { prospectId, step } });
  const s = sanitizeSteps(pr.campaign.steps)[step]; const send = pr.sends[0];
  if (send?.status === "queued" && s) { const vi = (pr.versions as Record<string, number>)[String(step)] ?? 0; const b = (pr.branch as Record<string, string>)[String(step)]; const versions = (s.type === "branch" ? (b === "no" ? s.no?.versions : s.yes?.versions) : s.versions) ?? []; const v = versions[vi] ?? versions[0]; if (v) await db.outreachSend.update({ where: { id: send.id }, data: { subject: v.subject, body: v.body } }); }
  bump(pr.campaignId); return { ok: true };
}
/** « Ne plus contacter » : champ sur la fiche, arrêt de toutes ses campaigns, historique. */
export async function setDoNotContact(contactId: string, on: boolean): Promise<ActionResult> {
  const me = await getMe(); const db = getDb(); const c = await db.contact.findFirst({ where: { id: contactId, deletedAt: null } }); if (!c) return { ok: false, error: "Contact introuvable" };
  await db.$transaction(async (tx) => {
    await tx.contact.update({ where: { id: contactId }, data: { doNotContact: on, version: { increment: 1 } } });
    await audit(tx, { userCode: me, entity: "contact", entityId: contactId, action: "update", before: { doNotContact: c.doNotContact }, after: { doNotContact: on } });
    if (on) await tx.interaction.create({ data: { id: ixId(), accountId: c.accountId, date: new Date(new Date().toISOString().slice(0, 10)), type: "Note", text: "Ne plus contacter (demande du contact)", authorCode: me, source: "outreach", participants: { create: [{ contactId, isPrimary: true }] } } });
  });
  if (on) await stopCampaignsForContact(contactId, "ne plus contacter");
  bump(); revalidatePath(`/contacts/${contactId}`); return { ok: true };
}
/** Tâche manuelle (note vocale, répondre) faite ou passée : historique sur la fiche, la campaign avance. */
/** Acceptation LinkedIn hors campaign : « Fait » (note vocale envoyée, historique sur la fiche si le contact est connu) ou « Retirer » (pas un prospect). */
export async function completeConnection(id: string, result: "done" | "dismiss"): Promise<ActionResult> {
  const me = await getMe(); const db = getDb(); const r = await db.outreachConnection.findUnique({ where: { id } }); if (!r) return { ok: false, error: "Introuvable" };
  if (r.doneAt || r.dismissedAt) return { ok: true };
  const now = new Date();
  await db.outreachConnection.update({ where: { id }, data: result === "done" ? { doneAt: now } : { dismissedAt: now } });
  if (result === "done" && r.contactId) {
    const c = await db.contact.findUnique({ where: { id: r.contactId }, select: { accountId: true } });
    if (c) { await db.interaction.create({ data: { id: ixId(), accountId: c.accountId, date: new Date(now.toISOString().slice(0, 10)), type: "Voice note", text: "Note vocale LinkedIn envoyée après acceptation de l'invitation", authorCode: me, source: "outreach", participants: { create: [{ contactId: r.contactId, isPrimary: true }] } } }); touchIndex(); }
  }
  return { ok: true };
}
/** Campaigns ouvertes pour le bouton « Ajouter à une campaign » du panneau contact. */
export async function listOpenCampaigns(): Promise<{ id: string; name: string; status: string; n: number }[]> { await getMe(); return openCampaigns(); }

export async function completeTask(taskId: string, result: "done" | "skip"): Promise<ActionResult> {
  const me = await getMe(); const db = getDb(); const t = await db.outreachTask.findUnique({ where: { id: taskId }, include: { prospect: { include: { campaign: true, contact: true } } } }); if (!t) return { ok: false, error: "Tâche introuvable" };
  if (t.doneAt || t.skippedAt) return { ok: true };
  const now = new Date();
  await db.outreachTask.update({ where: { id: taskId }, data: result === "done" ? { doneAt: now } : { skippedAt: now } });
  if (result === "done" && t.kind !== "call") await db.interaction.create({ data: { id: ixId(), accountId: t.prospect.contact.accountId, date: new Date(now.toISOString().slice(0, 10)), type: t.kind === "voice" ? "Voice note" : t.kind === "reply" ? "LinkedIn" : "Note", text: `${t.kind === "voice" ? "Note vocale LinkedIn envoyée" : t.kind === "reply" ? "Réponse envoyée" : "Tâche faite"} · campaign « ${t.prospect.campaign.name} »${t.step < 900 ? ` · étape ${t.step + 1}` : ""}`, authorCode: me, source: "outreach", participants: { create: [{ contactId: t.prospect.contactId, isPrimary: true }] } } });
  if (t.step < 900 && t.prospect.state === "task") await db.outreachProspect.update({ where: { id: t.prospectId }, data: { state: "active" } });
  const r = await outreachTick().catch((e) => { console.error("[outreach] passage après tâche :", (e as Error).message); return null; });
  if (r?.errors.length) console.error("[outreach] erreurs :", r.errors.join(" | "));
  bump(t.prospect.campaignId); return { ok: true };
}
/** Réponse constatée à la main (sans webhook) : arrêt de la campaign pour ce prospect. */
export async function markReplied(prospectId: string, channel: "email" | "linkedin", excerpt = ""): Promise<ActionResult> {
  await getMe(); await onReply(prospectId, { channel, excerpt }); bump(); return { ok: true };
}

/* ---------- Règles, comptes, moteur ---------- */
export async function saveOutreachSettings(input: unknown): Promise<ActionResult> {
  const me = await getMe(); const s: OutreachSettings = normalizeOutreachSettings(input); const before = await outreachSettings();
  await writeOutreachSettings(s);
  await getDb().auditLog.create({ data: { userCode: me, entity: "outreach", entityId: "settings", action: "update", before: { ...before }, after: { ...s } } });
  bump(); return { ok: true };
}
const AccountInput = z.object({ owner: z.enum(["BL", "PM", "LO"]), channel: z.enum(["linkedin", "email"]), providerAccountId: z.string().trim().max(120).default(""), label: z.string().trim().max(120).default("") });
/** Enregistre (ou met à jour) un compte expéditeur : identifiant du compte Unipile saisi, ou lien de connexion hébergé. */
export async function saveOutreachAccount(input: unknown): Promise<ActionResult & { link?: string }> {
  const me = await getMe(); const p = AccountInput.safeParse(input); if (!p.success) return { ok: false, error: "Compte invalide" };
  if (p.data.owner === "LO" && p.data.channel === "linkedin") return { ok: false, error: "Lola n'a pas de LinkedIn" };
  const db = getDb(); const existing = await db.outreachAccount.findUnique({ where: { ownerCode_channel: { ownerCode: p.data.owner, channel: p.data.channel } } });
  const rampStart = existing?.rampStart ?? new Date(new Date().toISOString().slice(0, 10));
  const status = p.data.providerAccountId ? "connected" : "pending";
  await db.outreachAccount.upsert({ where: { ownerCode_channel: { ownerCode: p.data.owner, channel: p.data.channel } }, create: { ownerCode: p.data.owner, channel: p.data.channel, providerAccountId: p.data.providerAccountId, label: p.data.label, status, rampStart, connectedAt: status === "connected" ? new Date() : null }, update: { providerAccountId: p.data.providerAccountId, label: p.data.label, status, connectedAt: status === "connected" ? new Date() : existing?.connectedAt ?? null, lastError: "" } });
  await db.auditLog.create({ data: { userCode: me, entity: "outreach_account", entityId: `${p.data.owner}|${p.data.channel}`, action: existing ? "update" : "create", after: { status, label: p.data.label } } });
  let link: string | undefined;
  if (!p.data.providerAccountId && unipile.unipileConfigured()) {
    const origin = process.env.AUTH_URL?.replace(/\/$/, "") || process.env.NEXTAUTH_URL?.replace(/\/$/, "") || "";
    const tok = process.env.UNIPILE_WEBHOOK_SECRET && process.env.UNIPILE_WEBHOOK_SECRET !== "-" ? `?token=${encodeURIComponent(process.env.UNIPILE_WEBHOOK_SECRET)}` : "";
    try { link = await unipile.hostedAuthLink({ providers: p.data.channel === "linkedin" ? ["LINKEDIN"] : ["GOOGLE", "MICROSOFT", "MAIL"], name: `${p.data.owner}:${p.data.channel}`, successUrl: `${origin}/outreach/regles?connecte=1`, failureUrl: `${origin}/outreach/regles?connecte=0`, notifyUrl: origin && tok ? `${origin}/api/webhooks/unipile${tok}` : undefined }); } catch (e) { bump(); return { ok: false, error: `Lien de connexion Unipile impossible : ${(e as Error).message}` }; }
  }
  bump(); return { ok: true, link };
}
export async function removeOutreachAccount(id: string): Promise<ActionResult> {
  const me = await getMe(); const db = getDb(); const a = await db.outreachAccount.findUnique({ where: { id } }); if (!a) return { ok: false, error: "Compte introuvable" };
  await db.outreachAccount.delete({ where: { id } });
  await db.auditLog.create({ data: { userCode: me, entity: "outreach_account", entityId: `${a.ownerCode}|${a.channel}`, action: "delete" } });
  bump(); return { ok: true };
}
/** Relit l'état des comptes chez Unipile (rapprochement par identifiant de compte). */
export async function refreshOutreachAccounts(): Promise<ActionResult & { n?: number }> {
  await getMe(); if (!unipile.unipileConfigured()) return { ok: false, error: "Unipile non configuré (UNIPILE_API_KEY, UNIPILE_DSN)" };
  try {
    const list = await unipile.listAccounts(); const db = getDb(); let n = 0;
    for (const a of await db.outreachAccount.findMany()) {
      // compte connecté par le lien hébergé : Unipile le nomme « CODE:canal », on récupère son identifiant
      if (!a.providerAccountId) { const byName = list.find((x) => x.name === `${a.ownerCode}:${a.channel}`); if (!byName) continue; await db.outreachAccount.update({ where: { id: a.id }, data: { providerAccountId: byName.id } }); a.providerAccountId = byName.id; }
      const u = list.find((x) => x.id === a.providerAccountId);
      const ok = !!u && (u.sources ?? []).every((s) => !s.status || s.status === "OK");
      await db.outreachAccount.update({ where: { id: a.id }, data: { status: u ? (ok ? "connected" : "disconnected") : "disconnected", lastError: u ? (ok ? "" : "source en erreur chez Unipile") : "compte absent chez Unipile", label: a.label || u?.name || "" } }); n++;
    }
    bump(); return { ok: true, n };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
/** Passage du moteur à la demande (bouton « Lancer un passage »). */
export async function runOutreachTick(): Promise<ActionResult & { result?: TickResult }> {
  await getMe(); const result = await outreachTick(); bump(); return { ok: true, result };
}
/** Statut de participation à un évènement (webinar) : inscrit, présent, absent. */
export async function setParticipation(contactId: string, eventId: string, participation: "" | "registered" | "attended" | "noshow"): Promise<ActionResult> {
  const me = await getMe(); const db = getDb();
  const ce = await db.contactEvent.findUnique({ where: { contactId_eventId: { contactId, eventId } } });
  if (ce) await db.contactEvent.update({ where: { contactId_eventId: { contactId, eventId } }, data: { participation } }); else await db.contactEvent.create({ data: { contactId, eventId, participation } });
  await db.auditLog.create({ data: { userCode: me, entity: "contact_event", entityId: `${contactId}|${eventId}`, action: "update", after: { participation } } });
  revalidatePath("/events"); bump(); return { ok: true };
}
export type { OutreachStep };
export const stepLabelOf = async (s: OutreachStep) => stepLabel(s);
