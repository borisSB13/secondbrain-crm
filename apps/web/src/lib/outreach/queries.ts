import "server-only";
import { getDb } from "@/lib/db";
import { firstEmailSubject, stepLabel, dayLabel, sanitizeSteps, stepDueDate, type OutreachStep, type OutreachRules, type OutreachAnchor, type OutreachCriteria, type OutreachSettings, SENDER_LABELS, type OutreachSender, dailyCap } from "@sbcrm/core";
import { outreachSettings } from "./settings";
import { ensureOutreachTemplates } from "./seed";

const d = (x: Date | null | undefined) => (x ? x.toISOString().slice(0, 10) : "");
const dt = (x: Date | null | undefined) => (x ? x.toISOString() : "");
export const ACTIVE_STATES = ["active", "task", "paused"];

/* ---------- Templates ---------- */
export type TemplateRow = { id: string; name: string; subject: string; steps: number; targets: string; anchor: OutreachAnchor | null; campaigns: number; updatedAt: string };
export async function templatesList(): Promise<TemplateRow[]> {
  await ensureOutreachTemplates();
  const rows = await getDb().outreachTemplate.findMany({ where: { active: true }, orderBy: { createdAt: "asc" }, include: { _count: { select: { campaigns: true } } } });
  return rows.map((t) => { const steps = sanitizeSteps(t.steps); return { id: t.id, name: t.name, subject: firstEmailSubject(steps), steps: steps.length, targets: t.targets, anchor: (t.anchor as OutreachAnchor | null) ?? null, campaigns: t._count.campaigns, updatedAt: dt(t.updatedAt) }; });
}
export type TemplateDetail = { id: string; name: string; purpose: string; targets: string; note: string; anchor: OutreachAnchor | null; rules: OutreachRules; steps: OutreachStep[] };
export async function templateDetail(id: string): Promise<TemplateDetail | null> {
  const t = await getDb().outreachTemplate.findUnique({ where: { id } }); if (!t) return null;
  return { id: t.id, name: t.name, purpose: t.purpose, targets: t.targets, note: t.note, anchor: (t.anchor as OutreachAnchor | null) ?? null, rules: (t.rules as OutreachRules) ?? {}, steps: sanitizeSteps(t.steps) };
}

/* ---------- Campaigns ---------- */
export type CampaignRow = { id: string; name: string; templateName: string; sender: OutreachSender; senderLabel: string; sourceLabel: string; createdAt: string; startDate: string; status: string; n: number; active: number; replied: number; done: number; stopped: number; stepsTotal: number; stepReached: number; pct: number; pausedReason: string };
export async function campaignsList(owner?: string): Promise<CampaignRow[]> {
  const rows = await getDb().outreachCampaign.findMany({ orderBy: [{ createdAt: "desc" }], include: { prospects: { select: { state: true, step: true, ownerCode: true } } } });
  return rows.filter((c) => !owner || c.sender === owner || (c.sender === "owner" && c.prospects.some((p) => p.ownerCode === owner))).map((c) => {
    const ps = c.prospects; const steps = sanitizeSteps(c.steps).length;
    const cnt = (st: string[]) => ps.filter((p) => st.includes(p.state)).length;
    const reached = ps.length ? Math.max(0, ...ps.filter((p) => ACTIVE_STATES.includes(p.state)).map((p) => p.step)) : 0;
    const pct = ps.length && steps ? Math.round((ps.reduce((s, p) => s + (p.state === "done" || p.state === "replied" || p.state === "stopped" ? steps : Math.min(p.step, steps)), 0) / (ps.length * steps)) * 100) : 0;
    return { id: c.id, name: c.name, templateName: c.templateName, sender: c.sender as OutreachSender, senderLabel: SENDER_LABELS[c.sender as OutreachSender] ?? c.sender, sourceLabel: c.sourceLabel, createdAt: d(c.createdAt), startDate: d(c.startDate), status: c.status, n: ps.length, active: cnt(ACTIVE_STATES), replied: cnt(["replied"]), done: cnt(["done"]), stopped: cnt(["stopped", "removed"]), stepsTotal: steps, stepReached: reached, pct, pausedReason: "" };
  });
}

export type ProspectRowUI = {
  id: string; contactId: string; fn: string; ln: string; ti: string; an: string; accountId: string; owner: string; sender: string; step: number; state: string; stopReason: string; shift: number;
  next: string; nextAt: string; personalized: boolean; branch: Record<string, string>; versions: Record<string, number>; base: string; manual: boolean;
};
export type StepStat = { idx: number; label: string; day: string; done: number; queued: number; todo: number; skipped: number };
export type CampaignDetail = {
  id: string; name: string; templateId: string | null; templateName: string; sender: OutreachSender; senderLabel: string; purpose: string; targets: string; anchor: OutreachAnchor | null; rules: OutreachRules; steps: OutreachStep[];
  status: string; startDate: string; criteria: OutreachCriteria | null; sourceLabel: string; dryRun: boolean; changeLog: { at: string; by: string; text: string }[]; createdAt: string; launchedAt: string;
  prospects: ProspectRowUI[]; stats: StepStat[]; counts: { n: number; active: number; task: number; paused: number; replied: number; done: number; stopped: number; queuedToday: number; sentTotal: number }; lockedSteps: number; estimatedEnd: string;
};
export async function campaignDetail(id: string): Promise<CampaignDetail | null> {
  const db = getDb();
  const c = await db.outreachCampaign.findUnique({ where: { id }, include: { prospects: { include: { contact: { select: { firstName: true, lastName: true, title: true, accountId: true, account: { select: { name: true, ownerCode: true } } } }, sends: true, tasks: true, overrides: { select: { step: true } } }, orderBy: { importedAt: "asc" } } } });
  if (!c) return null;
  const steps = sanitizeSteps(c.steps); const today = new Date().toISOString().slice(0, 10);
  const prospects: ProspectRowUI[] = c.prospects.map((p) => {
    const s = steps[p.step]; const send = p.sends.find((x) => x.step === p.step); const task = p.tasks.find((x) => x.step === p.step);
    let next = "", nextAt = "";
    if (p.state === "replied") next = "A répondu · suite sur la fiche"; else if (p.state === "stopped" || p.state === "removed") next = p.stopReason; else if (p.state === "done") next = "Terminé"; else if (p.state === "paused") { next = "En pause"; nextAt = dt(p.pausedUntil); }
    else if (s) {
      if (task && !task.doneAt && !task.skippedAt) { next = task.kind === "call" ? "Cold call · dans Chasse" : task.kind === "voice" ? "Note vocale · à faire" : "À traiter à la main"; nextAt = dt(task.dueAt); }
      else if (send && (send.status === "queued" || send.status === "locked")) { next = `${stepLabel(s)} · planifié`; nextAt = dt(send.scheduledAt); }
      else { next = stepLabel(s); nextAt = stepDueDate(d(p.baseDate), s, p.shiftDays) + "T00:00:00.000Z"; }
    }
    return { id: p.id, contactId: p.contactId, fn: p.contact.firstName, ln: p.contact.lastName, ti: p.contact.title, an: p.contact.account.name, accountId: p.contact.accountId, owner: p.ownerCode || p.contact.account.ownerCode, sender: p.senderCode, step: p.step, state: p.state, stopReason: p.stopReason, shift: p.shiftDays, next, nextAt, personalized: p.overrides.length > 0, branch: p.branch as Record<string, string>, versions: p.versions as Record<string, number>, base: d(p.baseDate), manual: p.addedManually };
  });
  const stats: StepStat[] = steps.map((s, idx) => {
    let done = 0, queued = 0, todo = 0, skipped = 0;
    for (const p of c.prospects) {
      if (p.step > idx || ["done", "replied"].includes(p.state) && p.step >= idx) { const send = p.sends.find((x) => x.step === idx); const task = p.tasks.find((x) => x.step === idx); if (send?.status === "sent" || task?.doneAt) done++; else skipped++; }
      else if (p.step === idx && ACTIVE_STATES.includes(p.state)) { const send = p.sends.find((x) => x.step === idx); const task = p.tasks.find((x) => x.step === idx); if ((send && ["queued", "locked"].includes(send.status)) || (task && !task.doneAt && !task.skippedAt)) queued++; else todo++; }
      else if (ACTIVE_STATES.includes(p.state)) todo++;
    }
    return { idx, label: stepLabel(s), day: dayLabel(s), done, queued, todo, skipped };
  });
  const cnt = (st: string[]) => c.prospects.filter((p) => st.includes(p.state)).length;
  const queuedToday = c.prospects.reduce((n, p) => n + p.sends.filter((x) => x.status === "queued" && d(x.scheduledAt) <= today).length, 0);
  const sentTotal = c.prospects.reduce((n, p) => n + p.sends.filter((x) => x.status === "sent").length, 0);
  const lockedSteps = c.status === "draft" || c.status === "scheduled" ? 0 : Math.max(0, ...c.prospects.filter((p) => ACTIVE_STATES.includes(p.state)).map((p) => p.step + (p.state === "task" ? 1 : 0)));
  const last = steps.length ? c.prospects.filter((p) => ACTIVE_STATES.includes(p.state)).map((p) => stepDueDate(d(p.baseDate), steps[steps.length - 1], p.shiftDays)).sort().pop() ?? "" : "";
  return {
    id: c.id, name: c.name, templateId: c.templateId, templateName: c.templateName, sender: c.sender as OutreachSender, senderLabel: SENDER_LABELS[c.sender as OutreachSender] ?? c.sender, purpose: c.purpose, targets: c.targets, anchor: (c.anchor as OutreachAnchor | null) ?? null, rules: (c.rules as OutreachRules) ?? {}, steps,
    status: c.status, startDate: d(c.startDate), criteria: (c.criteria as OutreachCriteria | null) ?? null, sourceLabel: c.sourceLabel, dryRun: c.dryRun, changeLog: (c.changeLog as { at: string; by: string; text: string }[]) ?? [], createdAt: d(c.createdAt), launchedAt: dt(c.launchedAt),
    prospects, stats, counts: { n: c.prospects.length, active: cnt(["active"]), task: cnt(["task"]), paused: cnt(["paused"]), replied: cnt(["replied"]), done: cnt(["done"]), stopped: cnt(["stopped", "removed"]), queuedToday, sentTotal }, lockedSteps, estimatedEnd: last,
  };
}

/** Messages d'un prospect (fiche) : étapes passées figées, étapes à venir modifiables (override). */
export type ProspectMessages = { prospectId: string; campaignId: string; campaignName: string; state: string; step: number; shift: number; stopReason: string; sender: string; owner: string; nextLabel: string; nextAt: string; steps: { idx: number; label: string; day: string; due: string; past: boolean; subject: string; body: string; overridden: boolean; sent: { at: string; status: string; dryRun: boolean } | null; task: { kind: string; done: boolean } | null; branch: string; versionName: string }[] };
export async function prospectMessages(prospectId: string): Promise<ProspectMessages | null> {
  const p = await getDb().outreachProspect.findUnique({ where: { id: prospectId }, include: { campaign: true, sends: true, tasks: true, overrides: true, contact: { select: { account: { select: { ownerCode: true } } } } } });
  if (!p) return null;
  const steps = sanitizeSteps(p.campaign.steps); const base = d(p.baseDate);
  const vs = p.versions as Record<string, number>; const br = p.branch as Record<string, string>;
  const rows = steps.map((s, idx) => {
    const o = p.overrides.find((x) => x.step === idx); const send = p.sends.find((x) => x.step === idx); const task = p.tasks.find((x) => x.step === idx);
    const b = br[String(idx)]; const versions = (s.type === "branch" ? (b === "no" ? s.no?.versions : s.yes?.versions) : s.versions) ?? [];
    const vi = vs[String(idx)] ?? 0; const v = versions[vi] ?? versions[0] ?? { name: "", subject: "", body: "" };
    const past = idx < p.step || !!send?.sentAt || !!task?.doneAt || (idx === p.step && (send?.status === "locked" || !!task));
    return { idx, label: stepLabel(s), day: dayLabel(s), due: stepDueDate(base, s, p.shiftDays), past, subject: o?.subject ?? (send?.status === "sent" ? send.subject : v.subject), body: o?.body ?? (send?.status === "sent" ? send.body : v.body), overridden: !!o, sent: send?.sentAt ? { at: dt(send.sentAt), status: send.status, dryRun: send.dryRun } : null, task: task ? { kind: task.kind, done: !!(task.doneAt || task.skippedAt) } : null, branch: b ?? "", versionName: versions.length > 1 ? v.name || `Version ${String.fromCharCode(65 + vi)}` : "" };
  });
  const cur = rows[p.step];
  return { prospectId: p.id, campaignId: p.campaignId, campaignName: p.campaign.name, state: p.state, step: p.step, shift: p.shiftDays, stopReason: p.stopReason, sender: p.senderCode, owner: p.ownerCode || p.contact.account.ownerCode, nextLabel: cur ? `${cur.label} · ${cur.day}` : "", nextAt: cur?.due ?? "", steps: rows };
}
/** Campaigns d'un contact (panneau contact). */
export async function contactOutreach(contactId: string): Promise<ProspectMessages[]> {
  const ps = await getDb().outreachProspect.findMany({ where: { contactId }, orderBy: { importedAt: "desc" }, select: { id: true } });
  const out: ProspectMessages[] = []; for (const p of ps) { const m = await prospectMessages(p.id); if (m) out.push(m); }
  return out;
}

/* ---------- Envois planifiés et tâches ---------- */
export type SendRowUI = { id: string; at: string; status: string; channel: string; sender: string; fn: string; ln: string; an: string; contactId: string; prospectId: string; campaign: string; campaignId: string; step: number; label: string; subject: string; error: string; dryRun: boolean; personalized: boolean };
export type TaskRowUI = { id: string; prospectId: string; contactId: string; fn: string; ln: string; an: string; kind: string; owner: string; dueAt: string; text: string; campaign: string; campaignId: string; step: number; versionName: string; late: boolean; linkedinUrl: string; doneAt: string };
export async function sendsOfDay(day: string, owner?: string): Promise<{ sends: SendRowUI[]; caps: { code: string; channel: string; used: number; cap: number; ramp: boolean }[]; settings: OutreachSettings }> {
  const db = getDb(); const settings = await outreachSettings();
  const from = new Date(day + "T00:00:00Z"), to = new Date(day + "T23:59:59Z");
  const rows = await db.outreachSend.findMany({ where: { OR: [{ scheduledAt: { gte: new Date(from.getTime() - 86400000 * 2), lte: to }, status: { in: ["queued", "locked"] } }, { sentAt: { gte: from, lte: to } }, { status: { in: ["canceled", "failed"] }, updatedAt: { gte: from, lte: to } }], ...(owner ? { senderCode: owner } : {}) }, include: { prospect: { include: { contact: { select: { firstName: true, lastName: true, account: { select: { name: true } } } }, campaign: { select: { name: true, steps: true } }, overrides: { select: { step: true } } } } }, orderBy: { scheduledAt: "asc" } });
  const sends = rows.map((s) => { const steps = sanitizeSteps(s.prospect.campaign.steps); return { id: s.id, at: dt(s.sentAt ?? s.scheduledAt), status: s.status, channel: s.channel, sender: s.senderCode, fn: s.prospect.contact.firstName, ln: s.prospect.contact.lastName, an: s.prospect.contact.account.name, contactId: s.prospect.contactId, prospectId: s.prospectId, campaign: s.prospect.campaign.name, campaignId: s.prospect.campaignId, step: s.step, label: steps[s.step] ? stepLabel(steps[s.step]) : "", subject: s.subject, error: s.error, dryRun: s.dryRun, personalized: s.prospect.overrides.some((o) => o.step === s.step) }; });
  const accounts = await db.outreachAccount.findMany();
  const caps: { code: string; channel: string; used: number; cap: number; ramp: boolean }[] = [];
  for (const code of ["PM", "BL", "LO"]) for (const ch of ["email", "invite", "limsg"] as const) {
    if (code === "LO" && ch !== "email") continue;
    const acc = accounts.find((a) => a.ownerCode === code && a.channel === (ch === "email" ? "email" : "linkedin"));
    const used = rows.filter((s) => s.senderCode === code && s.channel === ch && s.status === "sent").length;
    const ramp = acc?.rampStart ? d(acc.rampStart) : null;
    caps.push({ code, channel: ch, used, cap: dailyCap(ch, settings, ramp, day), ramp: ch === "invite" && !!ramp && dailyCap(ch, settings, ramp, day) < settings.caps.invite });
  }
  return { sends, caps, settings };
}
export async function manualTasks(owner?: string, opts: { kinds?: string[]; done?: boolean; days?: number } = {}): Promise<TaskRowUI[]> {
  const where: Record<string, unknown> = { kind: { in: opts.kinds ?? ["voice", "reply", "custom"] } };
  if (owner) where.ownerCode = owner;
  if (opts.done) where.OR = [{ doneAt: { gte: new Date(Date.now() - (opts.days ?? 7) * 86400000) } }, { skippedAt: { gte: new Date(Date.now() - (opts.days ?? 7) * 86400000) } }]; else { where.doneAt = null; where.skippedAt = null; }
  const rows = await getDb().outreachTask.findMany({ where, include: { prospect: { include: { contact: { select: { firstName: true, lastName: true, linkedinUrl: true, account: { select: { name: true } } } }, campaign: { select: { name: true, steps: true } } } } }, orderBy: { dueAt: "asc" } });
  const now = Date.now();
  return rows.map((t) => { const steps = sanitizeSteps(t.prospect.campaign.steps); const s = steps[t.step]; const vs = (t.prospect.versions as Record<string, number>)[String(t.step)] ?? 0; const versions = s?.type === "branch" ? s.yes?.versions ?? [] : s?.versions ?? []; return { id: t.id, prospectId: t.prospectId, contactId: t.prospect.contactId, fn: t.prospect.contact.firstName, ln: t.prospect.contact.lastName, an: t.prospect.contact.account.name, kind: t.kind, owner: t.ownerCode, dueAt: dt(t.dueAt), text: t.text, campaign: t.prospect.campaign.name, campaignId: t.prospect.campaignId, step: t.step, versionName: versions.length > 1 ? versions[vs]?.name || `Version ${String.fromCharCode(65 + vs)}` : "", late: !t.doneAt && !t.skippedAt && now - t.dueAt.getTime() > 86400000, linkedinUrl: t.prospect.contact.linkedinUrl, doneAt: dt(t.doneAt ?? t.skippedAt) }; });
}

/* ---------- KPIs et comptes ---------- */
export async function outreachKpis(owner?: string) {
  const db = getDb(); const today = new Date().toISOString().slice(0, 10); const from = new Date(today + "T00:00:00Z"), to = new Date(today + "T23:59:59Z"); const m30 = new Date(Date.now() - 30 * 86400000);
  const ownerW = owner ? { OR: [{ senderCode: owner }, { ownerCode: owner }] } : {};
  const [inCamp, running, paused, sentToday, queuedToday, replied, rdv] = await Promise.all([
    db.outreachProspect.count({ where: { state: { in: ACTIVE_STATES }, campaign: { status: { in: ["running", "paused", "scheduled"] } }, ...ownerW } }),
    db.outreachCampaign.count({ where: { status: "running" } }), db.outreachCampaign.count({ where: { status: "paused" } }),
    db.outreachSend.count({ where: { status: "sent", sentAt: { gte: from, lte: to }, ...(owner ? { senderCode: owner } : {}) } }),
    db.outreachSend.count({ where: { status: "queued", scheduledAt: { lte: to }, ...(owner ? { senderCode: owner } : {}) } }),
    db.outreachProspect.count({ where: { state: "replied", updatedAt: { gte: m30 }, ...ownerW } }),
    db.outreachProspect.count({ where: { state: "stopped", stopReason: { contains: "RDV" }, updatedAt: { gte: m30 }, ...ownerW } }),
  ]);
  return { inCamp, running, paused, sentToday, queuedToday, replied, rdv };
}
export type AccountRowUI = { id: string; owner: string; channel: string; label: string; status: string; providerAccountId: string; rampStart: string; lastError: string; connectedAt: string };
export async function outreachAccounts(): Promise<AccountRowUI[]> {
  const rows = await getDb().outreachAccount.findMany({ orderBy: [{ ownerCode: "asc" }, { channel: "asc" }] });
  return rows.map((a) => ({ id: a.id, owner: a.ownerCode, channel: a.channel, label: a.label, status: a.status, providerAccountId: a.providerAccountId, rampStart: d(a.rampStart), lastError: a.lastError, connectedAt: dt(a.connectedAt) }));
}
/** Compte « tâches manuelles en attente » + acceptations hors campaign pour les badges (Chasse › Voice note). */
export async function voiceNoteCount(owner: string): Promise<number> {
  const db = getDb();
  const [a, b] = await Promise.all([db.outreachTask.count({ where: { ownerCode: owner, kind: { in: ["voice", "reply", "custom"] }, doneAt: null, skippedAt: null } }), db.outreachConnection.count({ where: { ownerCode: owner, doneAt: null, dismissedAt: null } })]);
  return a + b;
}
export type ConnectionRowUI = { id: string; owner: string; name: string; headline: string; linkedinUrl: string; contactId: string; fn: string; ln: string; an: string; acceptedAt: string; doneAt: string; late: boolean };
/** Acceptations d'invitation LinkedIn hors campaign (captées par Unipile) : à faire, ou faites sur `days` jours. */
export async function connections(owner: string, opts: { done?: boolean; days?: number } = {}): Promise<ConnectionRowUI[]> {
  const db = getDb(); const since = new Date(Date.now() - (opts.days ?? 7) * 86400000);
  const rows = await db.outreachConnection.findMany({ where: { ownerCode: owner, dismissedAt: null, ...(opts.done ? { doneAt: { gte: since } } : { doneAt: null }) }, orderBy: { acceptedAt: "desc" } });
  const ids = rows.map((r) => r.contactId).filter((x): x is string => !!x);
  const contacts = ids.length ? await db.contact.findMany({ where: { id: { in: ids } }, select: { id: true, firstName: true, lastName: true, account: { select: { name: true } } } }) : [];
  const byId = new Map(contacts.map((c) => [c.id, c]));
  return rows.map((r) => { const c = r.contactId ? byId.get(r.contactId) : undefined; return { id: r.id, owner: r.ownerCode, name: r.name, headline: r.headline, linkedinUrl: r.linkedinUrl.startsWith("http") ? r.linkedinUrl : "", contactId: c?.id ?? "", fn: c?.firstName ?? "", ln: c?.lastName ?? "", an: c?.account.name ?? "", acceptedAt: dt(r.acceptedAt), doneAt: dt(r.doneAt), late: !r.doneAt && Date.now() - r.acceptedAt.getTime() > 3 * 86400000 }; });
}
/** Campaigns ouvertes (brouillon, programmée, en cours, en pause) pour « Ajouter à une campaign » depuis une fiche. */
export async function openCampaigns(): Promise<{ id: string; name: string; status: string; n: number }[]> {
  const rows = await getDb().outreachCampaign.findMany({ where: { status: { in: ["draft", "scheduled", "running", "paused"] } }, select: { id: true, name: true, status: true, _count: { select: { prospects: true } } }, orderBy: { updatedAt: "desc" } });
  return rows.map((c) => ({ id: c.id, name: c.name, status: c.status, n: c._count.prospects }));
}
export async function activeCampaignCount(): Promise<number> { return getDb().outreachCampaign.count({ where: { status: { in: ["running", "scheduled", "paused"] } } }); }
