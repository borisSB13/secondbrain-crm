import "server-only";
import { getDb } from "../db";
import { aiEnabled } from "../ai";
import { getConfig, labelOf, type EventItem, type AppConfig } from "../config";
import { isKeyPeopleCategory, metInfo, photoWindow, defaultEventId, notionPageKey, type Met, type Followup } from "@sbcrm/core";
import { todayISO } from "../format";

export type EvPerson = {
  id: string; fn: string; ln: string; ti: string; jc: string; jcl: string; kp: boolean; co: string; st: string; li: boolean;
  /** inscrit à l'évènement (ligne contact_events) */ reg: boolean;
  met: Met | null; fu: Followup | null;
  /** URL de la vignette si une photo est visible */ photo: string | null;
  /** « déjà rencontré en RDV » */ rdv: { why: string[]; who: string[]; rdvDate: string } | null;
  /** dans ma liste de cold call */ cl: boolean;
};
export type EvAccount = { id: string; n: string; o: string; who: string; added: boolean; people: EvPerson[]; others: EvPerson[]; brief: boolean };
export type EventData = {
  me: string; ai: boolean; event: EventItem; events: EventItem[]; accounts: EvAccount[];
  assignments: { BL: string[]; PM: string[] } | null;
  /** photos stockées pour l'évènement (même hors fenêtre) : contactId → oui */ photoIds: string[];
  window: { from: number; to: number } | null;
  jc: AppConfig["jc"]; ct: AppConfig["ct"]; registrations: Record<string, number>;
};

/** Nombre d'inscrits par évènement (sert au choix par défaut et au sélecteur). */
export async function registrationCounts(): Promise<Record<string, number>> {
  const rows = await getDb().contactEvent.groupBy({ by: ["eventId"], _count: { _all: true } });
  return Object.fromEntries(rows.map((r) => [r.eventId, r._count._all]));
}

export async function resolveEventId(requested: string | undefined, cfg: AppConfig, regs: Record<string, number>): Promise<string> {
  if (requested && cfg.events.some((e) => e.id === requested)) return requested;
  return defaultEventId(cfg.events, regs, todayISO());
}

/** Toutes les données d'un évènement pour l'écran Events (evData + evPeople + evMetInfo + photos de crm.html). */
export async function eventData(eventId: string, me: string): Promise<EventData | null> {
  const db = getDb(); const cfg = await getConfig();
  const event = cfg.events.find((e) => e.id === eventId); if (!event) return null;
  const now = Date.now();
  await db.eventPhoto.deleteMany({ where: { expiresAt: { lt: new Date(now) } } }).catch(() => {});
  const [ces, tracking, assignments, photos, myList, regs] = await Promise.all([
    db.contactEvent.findMany({ where: { eventId, contact: { deletedAt: null } }, select: { contactId: true, met: true, followup: true, contact: { select: { accountId: true } } } }),
    db.accountEventTracking.findMany({ where: { eventId } }),
    db.eventAssignment.findMany({ where: { eventId } }),
    db.eventPhoto.findMany({ where: { eventId }, select: { contactId: true } }),
    db.callListEntry.findMany({ where: { ownerCode: me }, select: { contactId: true } }),
    registrationCounts(),
  ]);
  const accIds = new Set<string>([...ces.map((c) => c.contact.accountId), ...tracking.filter((t) => t.addedManually || (t.data as { add?: boolean } | null)?.add).map((t) => t.accountId)]);
  const [accounts, contacts] = await Promise.all([
    db.account.findMany({ where: { id: { in: [...accIds] }, deletedAt: null }, select: { id: true, name: true, ownerCode: true } }),
    db.contact.findMany({ where: { accountId: { in: [...accIds] }, deletedAt: null }, select: { id: true, firstName: true, lastName: true, title: true, jobCategory: true, isKeyPeople: true, country: true, status: true, linkedinUrl: true, accountId: true } }),
  ]);
  const briefs = new Set((await db.aiSummary.findMany({ where: { entity: "account", kind: "event_brief", entityId: { in: [...accIds] } }, select: { entityId: true } })).map((b) => b.entityId));
  const cids = contacts.map((c) => c.id);
  // « déjà rencontré en RDV » : RDV loggués + notes Notion (interactions avec URL Notion et liens de notes)
  const [ixs, links] = await Promise.all([
    db.interactionParticipant.findMany({ where: { contactId: { in: cids }, interaction: { deletedAt: null, OR: [{ type: "RDV" }, { notionUrl: { not: "" } }] } }, select: { contactId: true, interaction: { select: { type: true, date: true, authorCode: true, notionUrl: true } } } }),
    db.notionNoteLink.findMany({ where: { accountId: { in: [...accIds] } }, select: { pageKey: true, contactIds: true } }),
  ]);
  const rdvBy = new Map<string, { date: string; by: string }[]>(), notesBy = new Map<string, Set<string>>();
  for (const p of ixs) {
    if (p.interaction.type === "RDV") (rdvBy.get(p.contactId) ?? rdvBy.set(p.contactId, []).get(p.contactId)!).push({ date: p.interaction.date.toISOString().slice(0, 10), by: p.interaction.authorCode });
    if (p.interaction.notionUrl) (notesBy.get(p.contactId) ?? notesBy.set(p.contactId, new Set()).get(p.contactId)!).add(notionPageKey(p.interaction.notionUrl));
  }
  for (const l of links) for (const cid of l.contactIds) (notesBy.get(cid) ?? notesBy.set(cid, new Set()).get(cid)!).add(l.pageKey);
  const win = photoWindow(event.dateFrom, event.dateTo);
  const visible = win ? now >= win.from && now <= win.to : true;
  const photoSet = new Set(photos.map((p) => p.contactId)), cl = new Set(myList.map((m) => m.contactId));
  const ceBy = new Map(ces.map((c) => [c.contactId, c]));
  const accById = new Map(accounts.map((a) => [a.id, a]));
  const jcLabel = (jc: string) => labelOf(cfg.jc, jc);
  const person = (c: (typeof contacts)[number]): EvPerson => {
    const ce = ceBy.get(c.id); const acc = accById.get(c.accountId);
    return {
      id: c.id, fn: c.firstName, ln: c.lastName, ti: c.title, jc: c.jobCategory, jcl: jcLabel(c.jobCategory), kp: isKeyPeopleCategory(c.jobCategory, jcLabel), co: c.country, st: c.status, li: /linkedin\.com\/in\//i.test(c.linkedinUrl),
      reg: !!ce, met: (ce?.met as Met | null) ?? null, fu: (ce?.followup as Followup | null) ?? null,
      photo: visible && photoSet.has(c.id) ? `/api/event-photos/${encodeURIComponent(c.id)}/${encodeURIComponent(eventId)}` : null,
      rdv: metInfo({ rdvDates: rdvBy.get(c.id) ?? [], notionNotes: notesBy.get(c.id)?.size ?? 0, status: c.status, accountOwner: acc?.ownerCode ?? "" }), cl: cl.has(c.id),
    };
  };
  const byAcc = new Map<string, EvPerson[]>();
  for (const c of contacts) (byAcc.get(c.accountId) ?? byAcc.set(c.accountId, []).get(c.accountId)!).push(person(c));
  const trackBy = new Map(tracking.map((t) => [t.accountId, t]));
  const full = (a: string, b: string) => a.localeCompare(b, "fr", { sensitivity: "base" });
  const out: EvAccount[] = accounts.map((a) => {
    const all = (byAcc.get(a.id) ?? []).sort((x, y) => Number(y.reg) - Number(x.reg) || Number(!!y.met) - Number(!!x.met) || Number(!!y.rdv) - Number(!!x.rdv) || full(`${x.fn} ${x.ln}`, `${y.fn} ${y.ln}`));
    const t = trackBy.get(a.id);
    return { id: a.id, n: a.name, o: a.ownerCode, who: t?.who ?? "", added: !!t?.addedManually, people: all.filter((p) => p.reg), others: all.filter((p) => !p.reg), brief: briefs.has(a.id) };
  }).sort((x, y) => full(x.n, y.n));
  const asg = assignments.length ? { BL: assignments.find((a) => a.ownerCode === "BL")?.contactIds ?? [], PM: assignments.find((a) => a.ownerCode === "PM")?.contactIds ?? [] } : null;
  return { me, ai: aiEnabled(), event, events: cfg.events, accounts: out, assignments: asg, photoIds: [...photoSet], window: win, jc: cfg.jc, ct: cfg.ct, registrations: regs };
}
