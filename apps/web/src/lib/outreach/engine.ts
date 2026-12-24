import "server-only";
import { getDb } from "@/lib/db";
import type { Prisma } from "@sbcrm/db";
import { addDays, evalWhen, nextSendSlot, stepDueDate, stepWindowEnd, renderVars, linksToHtml, linksToPlain, stripLinks, dailyCap, tzForCountry, localParts, zonedTime, type OutreachStep, type OutreachRules, type OutreachSettings, type OutreachChannel, type OutreachCriteria } from "@sbcrm/core";
import { outreachSettings } from "./settings";
import * as unipile from "./unipile";
import { touchIndex } from "@/lib/indexCache";

/**
 * Moteur Outreach. Un passage par minute (instrumentation) ou à la demande (/api/outreach/tick) :
 *  1. campaigns programmées dont la date est atteinte → en cours ;
 *  2. chaque prospect actif avance dans ses étapes : conditions, envois planifiés (fenêtre, rythme aléatoire,
 *     plafonds), tâches manuelles (note vocale, répondre), cold call poussé dans la liste Chasse, branches ;
 *  3. les envois dus partent (ou sont simulés en mode essai) après relecture de la fiche contact.
 * Tout est idempotent : une ligne d'envoi unique par (prospect, étape), une tâche unique par (prospect, étape).
 */
const db = () => getDb();
const STOP_ACCOUNT = new Set(["3. Pipe", "4. Customer", "5. Customer"]);
const MEETING_STATUS = new Set(["RDV confirmé", "Ok pour RDV"]);
const ixId = () => `o-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const asSteps = (v: unknown): OutreachStep[] => (Array.isArray(v) ? (v as OutreachStep[]) : []);
const asRules = (v: unknown): OutreachRules => ((v && typeof v === "object" ? v : {}) as OutreachRules);
const SENDER_NAMES: Record<string, string> = { BL: "Boris", PM: "Paul", LO: "Lola" };

type ProspectRow = Prisma.OutreachProspectGetPayload<{ include: { contact: { include: { account: true; contactEvents: true } }; campaign: true; sends: true; tasks: true; overrides: true } }>;

/** Résultat d'un passage. */
export type TickResult = { started: number; advanced: number; scheduled: number; sent: number; failed: number; errors: string[] };

let running = false;
export async function outreachTick(now = new Date()): Promise<TickResult> {
  const res: TickResult = { started: 0, advanced: 0, scheduled: 0, sent: 0, failed: 0, errors: [] };
  if (running) return res; running = true;
  try {
    const settings = await outreachSettings(); const today = now.toISOString().slice(0, 10);
    // 1. campaigns programmées
    const starting = await db().outreachCampaign.updateMany({ where: { status: "scheduled", startDate: { lte: new Date(today) } }, data: { status: "running", launchedAt: now } });
    res.started = starting.count;
    // reprise des prospects en pause arrivés à échéance
    await db().outreachProspect.updateMany({ where: { state: "paused", pausedUntil: { lte: now } }, data: { state: "active", pausedUntil: null } });
    // 2. avancement des prospects actifs des campaigns en cours
    const prospects = await db().outreachProspect.findMany({ where: { state: { in: ["active", "task"] }, campaign: { status: "running" } }, include: { contact: { include: { account: true, contactEvents: true } }, campaign: true, sends: true, tasks: true, overrides: true }, orderBy: { importedAt: "asc" } });
    for (const p of prospects) {
      try { if (await advanceProspect(p, settings, now)) res.advanced++; } catch (e) { res.errors.push(`${p.id}: ${(e as Error).message}`); }
    }
    // 3. envois dus
    const r = await processSends(settings, now); res.sent += r.sent; res.failed += r.failed; res.errors.push(...r.errors);
    // campaigns terminées : plus aucun prospect actif
    const runningCamps = await db().outreachCampaign.findMany({ where: { status: "running" }, select: { id: true, _count: { select: { prospects: { where: { state: { in: ["active", "task", "paused"] } } } } } } });
    for (const c of runningCamps) if (c._count.prospects === 0) await db().outreachCampaign.update({ where: { id: c.id }, data: { status: "done" } });
    touchIndex();
  } finally { running = false; }
  return res;
}

/** Contexte des conditions d'une étape pour un prospect. */
function whenContext(p: ProspectRow): Parameters<typeof evalWhen>[1] {
  const crit = (p.campaign.criteria ?? {}) as OutreachCriteria;
  const ev = crit.eventId ? p.contact.contactEvents.find((e) => e.eventId === crit.eventId) : undefined;
  const part = ev?.participation === "attended" || ev?.participation === "noshow" || ev?.participation === "registered" ? (ev.participation as "attended" | "noshow" | "registered") : "";
  return { connected: !!p.connectedAt, callConnected: p.callConnected, participation: part, meeting: MEETING_STATUS.has(p.contact.status) };
}
const baseISO = (p: ProspectRow) => p.baseDate.toISOString().slice(0, 10);

/** Fait avancer un prospect autant que possible ; renvoie vrai s'il a changé d'étape ou d'état. */
async function advanceProspect(p: ProspectRow, settings: OutreachSettings, now: Date): Promise<boolean> {
  const steps = asSteps(p.campaign.steps); const today = now.toISOString().slice(0, 10);
  let changed = false; let step = p.step; let guard = 0; let waitingTask = false;
  // garde-fous relus à chaque passage
  const stop = stopReasonFor(p.contact);
  if (stop) { await stopProspect(p.id, stop, p.contact.id); return true; }
  while (guard++ < 20) {
    const s = steps[step];
    if (!s) { await db().outreachProspect.update({ where: { id: p.id }, data: { step, state: "done", stopReason: "" } }); return true; }
    const due = stepDueDate(baseISO(p), s, p.shiftDays);
    if (due > today) break; // pas encore due
    if (!evalWhen(s.when, whenContext(p))) { step++; changed = true; continue; } // condition non remplie : étape sautée
    const r = await runStep(p, s, step, settings, now);
    if (r === "task") { waitingTask = true; break; }
    if (r === "wait") break;
    step++; changed = true;
  }
  const state = waitingTask ? "task" : "active";
  if (step !== p.step || state !== p.state) await db().outreachProspect.update({ where: { id: p.id }, data: { step, state } });
  return changed;
}

/** Exécute (ou prépare) une étape ; "next" si elle est terminée, "wait" si un envoi est en file, "task" si une tâche manuelle est en cours. */
async function runStep(p: ProspectRow, s: OutreachStep, idx: number, settings: OutreachSettings, now: Date): Promise<"next" | "wait" | "task"> {
  const today = now.toISOString().slice(0, 10);
  if (s.type === "email" || s.type === "invite" || s.type === "limsg" || s.type === "inmail") {
    if (s.type === "email" && (p.emailBounced || !p.contact.email)) return "next";
    if (s.type === "invite" && (p.connectedAt || !p.contact.linkedinUrl)) return "next";
    if ((s.type === "limsg" && !p.connectedAt) || ((s.type === "limsg" || s.type === "inmail") && !p.contact.linkedinUrl)) return "next";
    return ensureSend(p, s, idx, s.type, settings, now);
  }
  if (s.type === "task") {
    if (s.task === "call") return ensureCallEntry(p, s, idx, now);
    return ensureTask(p, idx, s.task ?? "custom", renderVars(s.versions?.[0]?.body ?? "", vars(p)), now);
  }
  if (s.type === "branch") {
    const branch = (p.branch as Record<string, string>)[String(idx)];
    if (branch === "yes" || (!branch && p.connectedAt)) {
      if (!branch) await setBranch(p, idx, "yes");
      const k = s.yes?.kind ?? "voice";
      if (k === "limsg") return ensureSend(p, s, idx, "limsg", settings, now, "yes");
      return ensureTask(p, idx, "voice", renderVars(pickVersionText(p, s, idx, "yes").body, vars(p)), now);
    }
    const after = s.no?.after ?? 3; const deadline = addDays(stepDueDate(baseISO(p), s, p.shiftDays), after);
    if (branch !== "no" && today < deadline && (p.inviteSentAt || !p.contact.linkedinUrl)) return "wait"; // on laisse à l'invitation le temps d'être acceptée
    if (!branch) await setBranch(p, idx, "no");
    const k = s.no?.kind ?? "inmail";
    if (k === "skip") return "next";
    if (k === "call") return ensureCallEntry(p, s, idx, now, pickVersionText(p, s, idx, "no").body);
    if (!p.contact.linkedinUrl) return "next";
    return ensureSend(p, s, idx, "inmail", settings, now, "no");
  }
  return "next";
}
async function setBranch(p: ProspectRow, idx: number, v: "yes" | "no") {
  const b = { ...(p.branch as Record<string, string>), [String(idx)]: v }; (p as { branch: unknown }).branch = b;
  await db().outreachProspect.update({ where: { id: p.id }, data: { branch: b } });
}
/** Version A/B tirée (et gardée) pour un prospect et une étape ; override éventuel. */
function pickVersionText(p: ProspectRow, s: OutreachStep, idx: number, branch?: "yes" | "no"): { subject: string; body: string; versionIdx: number } {
  const o = p.overrides.find((x) => x.step === idx);
  const versions = (branch === "yes" ? s.yes?.versions : branch === "no" ? s.no?.versions : s.versions) ?? [];
  const vs = (p.versions as Record<string, number>); let vi = vs[String(idx)];
  if (vi == null || !versions[vi]) { vi = versions.length > 1 ? Math.floor(Math.random() * versions.length) : 0; vs[String(idx)] = vi; void db().outreachProspect.update({ where: { id: p.id }, data: { versions: vs } }).catch(() => {}); }
  const v = versions[vi] ?? { subject: "", body: "" };
  return { subject: o?.subject || v.subject || "", body: o?.body || v.body || "", versionIdx: vi };
}
function senderFor(p: ProspectRow): string { return p.senderCode || (p.campaign.sender === "owner" ? p.contact.account.ownerCode || p.ownerCode : p.campaign.sender); }
/** Compte expéditeur d'un canal : Lola n'a pas de LinkedIn, ses étapes LinkedIn partent du propriétaire du contact. */
function accountCodeFor(p: ProspectRow, channel: OutreachChannel): string { const s = senderFor(p); return channel !== "email" && s === "LO" ? (p.contact.account.ownerCode || p.ownerCode || "BL") : s; }

async function ensureSend(p: ProspectRow, s: OutreachStep, idx: number, channel: OutreachChannel, settings: OutreachSettings, now: Date, branch?: "yes" | "no"): Promise<"next" | "wait"> {
  const ex = p.sends.find((x) => x.step === idx);
  if (ex) return ex.status === "sent" || ex.status === "skipped" || ex.status === "failed" ? "next" : "wait";
  const sender = accountCodeFor(p, channel);
  const last = await db().outreachSend.findFirst({ where: { senderCode: sender, status: { in: ["queued", "locked", "sent"] }, scheduledAt: { gte: new Date(now.getTime() - 86400000) } }, orderBy: { scheduledAt: "desc" }, select: { scheduledAt: true } });
  const earliest = new Date(Math.max(now.getTime(), zonedTime(stepDueDate(baseISO(p), s, p.shiftDays), settings.window.from, tzForCountry(p.contact.country || p.contact.account.country)).getTime()));
  const at = nextSendSlot(earliest, settings, p.contact.country || p.contact.account.country, last?.scheduledAt ?? null);
  const t = pickVersionText(p, s, idx, branch);
  await db().outreachSend.create({ data: { prospectId: p.id, step: idx, channel, senderCode: sender, status: "queued", scheduledAt: at, subject: t.subject, body: t.body } });
  return "wait";
}
async function ensureTask(p: ProspectRow, idx: number, kind: string, text: string, now: Date): Promise<"next" | "task"> {
  const ex = p.tasks.find((x) => x.step === idx);
  if (ex) return ex.doneAt || ex.skippedAt ? "next" : "task";
  await db().outreachTask.create({ data: { prospectId: p.id, step: idx, kind, ownerCode: p.ownerCode || p.contact.account.ownerCode, dueAt: now, text } });
  return "task";
}
/** Étape cold call : ligne dans la liste Chasse du propriétaire, avec origine, script, fenêtre et essais. */
async function ensureCallEntry(p: ProspectRow, s: OutreachStep, idx: number, now: Date, script?: string): Promise<"next" | "task"> {
  const today = now.toISOString().slice(0, 10); const owner = p.ownerCode || p.contact.account.ownerCode || "BL";
  const windowEnd = stepWindowEnd(baseISO(p), s, p.shiftDays);
  const ex = await db().callListEntry.findUnique({ where: { contactId_ownerCode: { contactId: p.contactId, ownerCode: owner } } });
  const task = p.tasks.find((x) => x.step === idx);
  if (task?.doneAt || task?.skippedAt) return "next";
  if (!task) {
    await db().outreachTask.create({ data: { prospectId: p.id, step: idx, kind: "call", ownerCode: owner, dueAt: now, text: script ?? s.versions?.[0]?.body ?? "" } });
    const data = { source: "outreach", campaignId: p.campaignId, campaignName: p.campaign.name, step: idx + 1, script: stripLinks(renderVars(script ?? s.versions?.[0]?.body ?? "", vars(p))), windowEnd: new Date(windowEnd), maxAttempts: s.attempts ?? 3, attempts: 0 };
    if (ex) await db().callListEntry.update({ where: { id: ex.id }, data }); else await db().callListEntry.create({ data: { contactId: p.contactId, ownerCode: owner, ...data } });
    return "task";
  }
  // fin de fenêtre ou essais épuisés : l'étape se termine, la ligne repart si elle vient de la campaign
  const attempts = ex?.attempts ?? 0;
  if (today > windowEnd || attempts >= (s.attempts ?? 3) || p.callConnected) {
    await db().outreachTask.update({ where: { id: task.id }, data: { doneAt: now } });
    if (ex?.source === "outreach" && ex.campaignId === p.campaignId && !ex.callbackDate) await db().callListEntry.delete({ where: { id: ex.id } });
    return "next";
  }
  return "task";
}
function vars(p: ProspectRow) { const s = senderFor(p); return { FirstName: p.contact.firstName, Company: p.contact.account.name, Sender: SENDER_NAMES[s] ?? s }; }

/* ---------- Envois ---------- */
async function processSends(settings: OutreachSettings, now: Date): Promise<{ sent: number; failed: number; errors: string[] }> {
  const out = { sent: 0, failed: 0, errors: [] as string[] };
  const due = await db().outreachSend.findMany({ where: { status: "queued", scheduledAt: { lte: now } }, orderBy: { scheduledAt: "asc" }, take: 100, select: { id: true } });
  const sentToday = new Map<string, number>();
  const accounts = await db().outreachAccount.findMany();
  for (const d of due) {
    const lock = await db().outreachSend.updateMany({ where: { id: d.id, status: "queued" }, data: { status: "locked", lockedAt: now } });
    if (!lock.count) continue;
    const send = await db().outreachSend.findUnique({ where: { id: d.id }, include: { prospect: { include: { contact: { include: { account: true, contactEvents: true } }, campaign: true, sends: true, tasks: true, overrides: true } } } });
    if (!send) continue;
    const p = send.prospect;
    try {
      // filet de sécurité : relecture de la fiche juste avant l'envoi
      const stop = stopReasonFor(p.contact) || (p.state !== "active" && p.state !== "task" ? `prospect ${p.state}` : "") || (p.campaign.status !== "running" ? `campaign ${p.campaign.status}` : "");
      if (stop) { await db().outreachSend.update({ where: { id: send.id }, data: { status: "canceled", error: stop } }); if (stopReasonFor(p.contact)) await stopProspect(p.id, stop, p.contactId); continue; }
      // plafond du jour par compte et canal
      const channel = send.channel as OutreachChannel; const acc = accounts.find((a) => a.ownerCode === send.senderCode && a.channel === (channel === "email" ? "email" : "linkedin"));
      const key = `${send.senderCode}|${channel}`;
      if (!sentToday.has(key)) { const d0 = zonedTime(localParts(now, "Europe/Paris").ymd, "00:00", "Europe/Paris"); sentToday.set(key, await db().outreachSend.count({ where: { senderCode: send.senderCode, channel, status: "sent", sentAt: { gte: d0 } } })); }
      const cap = dailyCap(channel, settings, acc?.rampStart ? acc.rampStart.toISOString().slice(0, 10) : null, now.toISOString().slice(0, 10));
      if ((sentToday.get(key) ?? 0) >= cap) {
        const next = nextSendSlot(zonedTime(addDays(localParts(now, "Europe/Paris").ymd, 1), settings.window.from, "Europe/Paris"), settings, p.contact.country || p.contact.account.country, null);
        await db().outreachSend.update({ where: { id: send.id }, data: { status: "queued", lockedAt: null, scheduledAt: next, error: `plafond ${channel} atteint (${cap}/j), reporté` } }); continue;
      }
      const t = { subject: renderVars(send.subject, vars(p)), body: renderVars(send.body, vars(p)) };
      const dry = settings.dryRun || p.campaign.dryRun || !unipile.unipileConfigured() || !acc || acc.status !== "connected";
      let providerId = "", threadId: string | undefined, chatId: string | undefined;
      if (!dry) {
        const r = await sendViaProvider(acc!.providerAccountId, channel, p, t);
        providerId = r.id; threadId = r.threadId; chatId = r.chatId;
      }
      const ix = await db().interaction.create({ data: { id: ixId(), accountId: p.contact.accountId, date: new Date(now.toISOString().slice(0, 10)), type: channel === "email" ? "Email" : "LinkedIn", text: `${labelFor(channel)}${t.subject ? " · " + t.subject : ""} · campaign « ${p.campaign.name} » · étape ${send.step + 1}${dry ? " · mode essai" : ""}`, authorCode: send.senderCode, source: "outreach", extra: { outreach: { campaignId: p.campaignId, step: send.step, sendId: send.id, dryRun: dry } }, participants: { create: [{ contactId: p.contactId, isPrimary: true }] } } });
      await db().outreachSend.update({ where: { id: send.id }, data: { status: "sent", sentAt: now, dryRun: dry, providerMessageId: providerId || null, providerThreadId: threadId ?? null, subject: t.subject, body: t.body, interactionId: ix.id, error: "" } });
      const upd: Prisma.OutreachProspectUpdateInput = {};
      if (channel === "invite") upd.inviteSentAt = now; if (chatId) upd.providerChatId = chatId; if (threadId && !p.providerThreadId) upd.providerThreadId = threadId;
      if (Object.keys(upd).length) await db().outreachProspect.update({ where: { id: p.id }, data: upd });
      sentToday.set(key, (sentToday.get(key) ?? 0) + 1); out.sent++;
    } catch (e) {
      const msg = (e as Error).message.slice(0, 500); out.failed++; out.errors.push(`${send.id}: ${msg}`);
      const retry = new Date(now.getTime() + 30 * 60000);
      await db().outreachSend.update({ where: { id: send.id }, data: { status: send.error.startsWith("échec") && send.lockedAt && now.getTime() - send.createdAt.getTime() > 2 * 86400000 ? "failed" : "queued", lockedAt: null, scheduledAt: retry, error: `échec : ${msg}` } });
    }
  }
  return out;
}
const labelFor = (c: OutreachChannel) => (c === "email" ? "Email envoyé" : c === "invite" ? "Invitation LinkedIn envoyée" : c === "inmail" ? "InMail envoyé" : "Message LinkedIn envoyé");
async function sendViaProvider(accountId: string, channel: OutreachChannel, p: ProspectRow, t: { subject: string; body: string }): Promise<{ id: string; threadId?: string; chatId?: string }> {
  if (channel === "email") {
    const prev = p.sends.find((x) => x.status === "sent" && x.channel === "email" && x.providerMessageId);
    return unipile.sendEmail({ accountId, to: { address: p.contact.email, name: `${p.contact.firstName} ${p.contact.lastName}`.trim() }, subject: t.subject, html: linksToHtml(t.body), text: stripLinks(t.body), replyTo: t.subject ? null : prev?.providerMessageId ?? null });
  }
  const prof = await unipile.linkedinProfile(accountId, p.contact.linkedinUrl);
  if (prof.connected && !p.connectedAt) await db().outreachProspect.update({ where: { id: p.id }, data: { connectedAt: new Date() } });
  if (channel === "invite") return unipile.sendInvitation({ accountId, providerId: prof.providerId, message: linksToPlain(t.body) });
  return unipile.sendLinkedinMessage({ accountId, providerId: prof.providerId, text: linksToPlain(t.body), inmail: channel === "inmail", subject: t.subject });
}

/* ---------- Arrêts et signaux du CRM ---------- */
function stopReasonFor(c: { doNotContact: boolean; deletedAt: Date | null; status: string; account: { status: string; deletedAt: Date | null } }): string {
  if (c.deletedAt || c.account.deletedAt) return "contact supprimé";
  if (c.doNotContact) return "ne plus contacter";
  if (STOP_ACCOUNT.has(c.account.status)) return `compte en ${c.account.status}`;
  if (MEETING_STATUS.has(c.status)) return "RDV pris";
  return "";
}
/** Arrête un prospect : envois en attente annulés, tâches passées, ligne Chasse de la campaign retirée. */
export async function stopProspect(prospectId: string, reason: string, contactId?: string, state: "stopped" | "replied" | "removed" = "stopped"): Promise<void> {
  const d = db();
  const p = await d.outreachProspect.update({ where: { id: prospectId }, data: { state, stopReason: reason } });
  await d.outreachSend.updateMany({ where: { prospectId, status: { in: ["queued", "locked"] } }, data: { status: "canceled", error: reason } });
  await d.outreachTask.updateMany({ where: { prospectId, doneAt: null, skippedAt: null }, data: { skippedAt: new Date() } });
  await d.callListEntry.deleteMany({ where: { contactId: contactId ?? p.contactId, source: "outreach", campaignId: p.campaignId, callbackDate: null } });
}
/** Signal CRM sur un contact (ne plus contacter, RDV, suppression, fusion) : toutes ses campaigns s'arrêtent. */
export async function stopCampaignsForContact(contactId: string, reason: string): Promise<number> {
  const ps = await db().outreachProspect.findMany({ where: { contactId, state: { in: ["active", "task", "paused"] } }, select: { id: true } });
  for (const p of ps) await stopProspect(p.id, reason, contactId);
  return ps.length;
}
/** Signal CRM sur un compte (passage en Pipe ou Customer) : tous ses contacts en campaign s'arrêtent. */
export async function stopCampaignsForAccount(accountId: string, reason: string): Promise<number> {
  const ps = await db().outreachProspect.findMany({ where: { contact: { accountId }, state: { in: ["active", "task", "paused"] } }, select: { id: true, contactId: true } });
  for (const p of ps) await stopProspect(p.id, reason, p.contactId);
  return ps.length;
}
/** Fusion de contacts : les prospects de la fiche absorbée suivent la fiche conservée (ou s'arrêtent si elle y est déjà). */
export async function moveProspects(fromContactId: string, toContactId: string): Promise<void> {
  const ps = await db().outreachProspect.findMany({ where: { contactId: fromContactId } });
  for (const p of ps) {
    const dup = await db().outreachProspect.findUnique({ where: { campaignId_contactId: { campaignId: p.campaignId, contactId: toContactId } } });
    if (dup) await stopProspect(p.id, "fusionné avec une fiche déjà en campaign", fromContactId); else await db().outreachProspect.update({ where: { id: p.id }, data: { contactId: toContactId } });
  }
}
/** Résultat d'un cold call saisi dans Chasse : abouti → condition « nocall » fausse ; RDV ou pas intéressé → arrêt ; essais comptés. */
export async function onCallOutcome(contactId: string, ownerCode: string, outcome: string): Promise<void> {
  const d = db();
  const entry = await d.callListEntry.findUnique({ where: { contactId_ownerCode: { contactId, ownerCode } } });
  if (entry?.source === "outreach") await d.callListEntry.update({ where: { id: entry.id }, data: { attempts: { increment: 1 } } }).catch(() => {});
  const ps = await d.outreachProspect.findMany({ where: { contactId, state: { in: ["active", "task", "paused"] } }, select: { id: true } });
  if (!ps.length) return;
  if (outcome === "rdv") { for (const p of ps) await stopProspect(p.id, "RDV pris (cold call)", contactId); return; }
  if (outcome === "no") { for (const p of ps) await stopProspect(p.id, "pas intéressé (cold call)", contactId); return; }
  if (["disc", "int", "cb"].includes(outcome)) await d.outreachProspect.updateMany({ where: { id: { in: ps.map((p) => p.id) } }, data: { callConnected: true } });
}
/** Réponse d'un prospect (webhook ou saisie manuelle) : arrêt, historique, tâche « répondre » ou note vocale selon le template. */
export async function onReply(prospectId: string, p: { channel: "email" | "linkedin"; excerpt: string; at?: Date }): Promise<void> {
  const d = db(); const now = p.at ?? new Date();
  const pr = await d.outreachProspect.findUnique({ where: { id: prospectId }, include: { campaign: true, contact: true } });
  if (!pr || !["active", "task", "paused"].includes(pr.state)) return;
  const rules = asRules(pr.campaign.rules);
  await stopProspect(pr.id, "a répondu", pr.contactId, "replied");
  await d.interaction.create({ data: { id: ixId(), accountId: pr.contact.accountId, date: new Date(now.toISOString().slice(0, 10)), type: p.channel === "email" ? "Email" : "LinkedIn", text: `Réponse reçue · campaign « ${pr.campaign.name} »${p.excerpt ? " · " + p.excerpt.slice(0, 300) : ""}`, authorCode: pr.senderCode, source: "outreach", participants: { create: [{ contactId: pr.contactId, isPrimary: true }] } } });
  const kind = rules.reply?.task ?? "voice";
  if (kind !== "none") await d.outreachTask.upsert({ where: { prospectId_step: { prospectId: pr.id, step: 999 } }, update: {}, create: { prospectId: pr.id, step: 999, kind, ownerCode: pr.ownerCode, dueAt: now, text: p.excerpt.slice(0, 2000) } });
  if (pr.contact.status === "Pas adressé") await d.contact.update({ where: { id: pr.contactId }, data: { status: "Contacté" } }).catch(() => {});
}
/** Invitation acceptée (webhook relation.new, ou vérification avant envoi). */
export async function onConnected(prospectId: string, at = new Date()): Promise<void> {
  await db().outreachProspect.updateMany({ where: { id: prospectId, connectedAt: null }, data: { connectedAt: at } });
}
export async function onBounce(prospectId: string): Promise<void> {
  const pr = await db().outreachProspect.findUnique({ where: { id: prospectId }, include: { campaign: true } }); if (!pr) return;
  if (asRules(pr.campaign.rules).bounce === "stop") await stopProspect(pr.id, "email invalide", pr.contactId);
  else await db().outreachProspect.update({ where: { id: pr.id }, data: { emailBounced: true } });
}
export async function onOutOfOffice(prospectId: string, until?: Date | null): Promise<void> {
  const pr = await db().outreachProspect.findUnique({ where: { id: prospectId }, include: { campaign: true } }); if (!pr) return;
  const rules = asRules(pr.campaign.rules); if (rules.ooo && rules.ooo.on === false) return;
  const u = until ?? new Date(Date.now() + (rules.ooo?.days ?? 7) * 86400000);
  await db().outreachProspect.update({ where: { id: pr.id }, data: { state: "paused", pausedUntil: u } });
  await db().outreachSend.updateMany({ where: { prospectId: pr.id, status: "queued", scheduledAt: { lt: u } }, data: { scheduledAt: u } });
}
