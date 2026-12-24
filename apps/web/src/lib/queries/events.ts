import "server-only";
import { getDb } from "../db";
import { aiEnabled } from "../ai";
import { getConfig, labelOf, type EventItem, type AppConfig } from "../config";
import { isKeyPeopleCategory, metInfo, defaultEventId, notionPageKey, type Met, type Followup } from "@sbcrm/core";
import { todayISO } from "../format";

export type EvPerson = {
  // Les drapeaux faux et les valeurs nulles sont omis : la page embarque des milliers de personnes.
  id: string; fn: string; ln: string; ti: string; jcl: string; kp?: boolean; co: string;
  /** inscrit à l'évènement (ligne contact_events) */ reg?: boolean;
  met?: Met | null; fu?: Followup | null;
  /** « déjà rencontré en RDV » */ rdv?: { why: string[]; who: string[]; rdvDate: string } | null;
  /** dans ma liste de cold call */ cl?: boolean;
};
export type EvOther = { p: EvPerson; a: { id: string; n: string } };
/** Un RDV loggé avec le compte (pop-up « RDV » de l'écran Events). */
export type EvRdv = { id: string; date: string; title: string; by: string; who: { id: string; name: string }[] };
export type EvAccount = { id: string; n: string; o: string; who: string; added: boolean; people: EvPerson[]; others: EvPerson[]; brief: boolean; nRdv: number; rdvs: EvRdv[] };
export type EventData = {
  me: string; ai: boolean; event: EventItem; events: EventItem[]; accounts: EvAccount[];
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

/** Toutes les données d'un évènement pour l'écran Events (evData + evPeople + evMetInfo de crm.html). */
export async function eventData(eventId: string, me: string): Promise<EventData | null> {
  const db = getDb(); const cfg = await getConfig();
  const event = cfg.events.find((e) => e.id === eventId); if (!event) return null;
  const [ces, tracking, myList, regs] = await Promise.all([
    db.contactEvent.findMany({ where: { eventId, contact: { deletedAt: null } }, select: { contactId: true, met: true, followup: true, contact: { select: { accountId: true } } } }),
    db.accountEventTracking.findMany({ where: { eventId } }),
    db.callListEntry.findMany({ where: { ownerCode: me }, select: { contactId: true } }),
    registrationCounts(),
  ]);
  const accIds = new Set<string>([...ces.map((c) => c.contact.accountId), ...tracking.filter((t) => t.addedManually || (t.data as { add?: boolean } | null)?.add).map((t) => t.accountId)]);
  const [accounts, contacts] = await Promise.all([
    db.account.findMany({ where: { id: { in: [...accIds] }, deletedAt: null }, select: { id: true, name: true, ownerCode: true } }),
    db.contact.findMany({ where: { accountId: { in: [...accIds] }, deletedAt: null }, select: { id: true, firstName: true, lastName: true, title: true, jobCategory: true, country: true, status: true, accountId: true } }),
  ]);
  const cids = contacts.map((c) => c.id);
  // « déjà rencontré en RDV » : RDV loggués + notes Notion (interactions avec URL Notion et liens de notes)
  const [briefRows, ixs, links, rdvRows] = await Promise.all([
    db.aiSummary.findMany({ where: { entity: "account", kind: "event_brief", entityId: { in: [...accIds] } }, select: { entityId: true } }),
    db.interactionParticipant.findMany({ where: { contactId: { in: cids }, interaction: { deletedAt: null, OR: [{ type: "RDV" }, { notionUrl: { not: "" } }] } }, select: { contactId: true, interaction: { select: { id: true, accountId: true, type: true, date: true, authorCode: true, notionUrl: true } } } }),
    db.notionNoteLink.findMany({ where: { accountId: { in: [...accIds] } }, select: { pageKey: true, contactIds: true } }),
    db.interaction.findMany({ where: { accountId: { in: [...accIds] }, deletedAt: null, type: "RDV" }, orderBy: { date: "desc" }, select: { id: true, accountId: true, date: true, title: true, text: true, authorCode: true, participants: { orderBy: { isPrimary: "desc" }, select: { contact: { select: { id: true, firstName: true, lastName: true, deletedAt: true } } } } } }),
  ]);
  const briefs = new Set(briefRows.map((b) => b.entityId));
  // Liste des RDV par compte (pop-up « RDV » : date, titre, auteur, participants)
  const rdvsOf = new Map<string, EvRdv[]>();
  for (const r of rdvRows) (rdvsOf.get(r.accountId) ?? rdvsOf.set(r.accountId, []).get(r.accountId)!).push({ id: r.id, date: r.date.toISOString().slice(0, 10), title: (r.title || r.text).trim().slice(0, 120), by: r.authorCode, who: r.participants.filter((p) => !p.contact.deletedAt).map((p) => ({ id: p.contact.id, name: `${p.contact.firstName} ${p.contact.lastName}`.trim() })) });
  const rdvBy = new Map<string, { date: string; by: string }[]>(), notesBy = new Map<string, Set<string>>();
  for (const p of ixs) {
    if (p.interaction.type === "RDV") {
      (rdvBy.get(p.contactId) ?? rdvBy.set(p.contactId, []).get(p.contactId)!).push({ date: p.interaction.date.toISOString().slice(0, 10), by: p.interaction.authorCode });
    }
    if (p.interaction.notionUrl) (notesBy.get(p.contactId) ?? notesBy.set(p.contactId, new Set()).get(p.contactId)!).add(notionPageKey(p.interaction.notionUrl));
  }
  for (const l of links) for (const cid of l.contactIds) (notesBy.get(cid) ?? notesBy.set(cid, new Set()).get(cid)!).add(l.pageKey);
  const cl = new Set(myList.map((m) => m.contactId));
  const ceBy = new Map(ces.map((c) => [c.contactId, c]));
  const accById = new Map(accounts.map((a) => [a.id, a]));
  const jcLabel = (jc: string) => labelOf(cfg.jc, jc);
  const person = (c: (typeof contacts)[number]): EvPerson => {
    const ce = ceBy.get(c.id); const acc = accById.get(c.accountId);
    const p: EvPerson = { id: c.id, fn: c.firstName, ln: c.lastName, ti: c.title, jcl: jcLabel(c.jobCategory), co: c.country };
    if (isKeyPeopleCategory(c.jobCategory, jcLabel)) p.kp = true;
    if (ce) { p.reg = true; if (ce.met) p.met = ce.met as Met; if (ce.followup) p.fu = ce.followup as Followup; }
    const rdv = metInfo({ rdvDates: rdvBy.get(c.id) ?? [], notionNotes: notesBy.get(c.id)?.size ?? 0, status: c.status, accountOwner: acc?.ownerCode ?? "" }); if (rdv) p.rdv = rdv;
    if (cl.has(c.id)) p.cl = true;
    return p;
  };
  const byAcc = new Map<string, EvPerson[]>();
  for (const c of contacts) (byAcc.get(c.accountId) ?? byAcc.set(c.accountId, []).get(c.accountId)!).push(person(c));
  const trackBy = new Map(tracking.map((t) => [t.accountId, t]));
  const full = (a: string, b: string) => a.localeCompare(b, "fr", { sensitivity: "base" });
  const out: EvAccount[] = accounts.map((a) => {
    const all = (byAcc.get(a.id) ?? []).sort((x, y) => Number(!!y.reg) - Number(!!x.reg) || Number(!!y.met) - Number(!!x.met) || Number(!!y.rdv) - Number(!!x.rdv) || full(`${x.fn} ${x.ln}`, `${y.fn} ${y.ln}`));
    const t = trackBy.get(a.id);
    // `others` : seulement les non-inscrits déjà rencontrés ou en RDV (la recherche des autres passe par `searchEventOthers`,
    // sinon la page embarque des milliers de contacts et pèse plusieurs Mo sur mobile)
    return { id: a.id, n: a.name, o: a.ownerCode, who: t?.who ?? "", added: !!t?.addedManually, people: all.filter((p) => p.reg), others: all.filter((p) => !p.reg && (p.met || p.rdv)), brief: briefs.has(a.id), nRdv: (rdvsOf.get(a.id) ?? []).length, rdvs: rdvsOf.get(a.id) ?? [] };
  }).sort((x, y) => full(x.n, y.n));
  return { me, ai: aiEnabled(), event, events: cfg.events, accounts: out, jc: cfg.jc, ct: cfg.ct, registrations: regs };
}

/** Comptes présents à l'évènement : inscrits + comptes ajoutés à la main. */
async function eventAccountIds(eventId: string): Promise<string[]> {
  const db = getDb();
  const [ces, tracking] = await Promise.all([
    db.contactEvent.findMany({ where: { eventId, contact: { deletedAt: null } }, select: { contact: { select: { accountId: true } } } }),
    db.accountEventTracking.findMany({ where: { eventId }, select: { accountId: true, addedManually: true, data: true } }),
  ]);
  return [...new Set<string>([...ces.map((c) => c.contact.accountId), ...tracking.filter((t) => t.addedManually || (t.data as { add?: boolean } | null)?.add).map((t) => t.accountId)])];
}

/** Recherche « je viens de parler à… » parmi les contacts NON inscrits des comptes présents (nom, poste, société). */
export async function searchEventOthers(eventId: string, q: string, limit = 15): Promise<EvOther[]> {
  const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 4);
  if (!words.length || q.trim().length < 2) return [];
  const db = getDb(); const cfg = await getConfig();
  const accIds = await eventAccountIds(eventId); if (!accIds.length) return [];
  const rows = await db.contact.findMany({
    where: { accountId: { in: accIds }, deletedAt: null, contactEvents: { none: { eventId } }, AND: words.map((w) => ({ OR: [{ firstName: { contains: w, mode: "insensitive" as const } }, { lastName: { contains: w, mode: "insensitive" as const } }, { title: { contains: w, mode: "insensitive" as const } }, { account: { name: { contains: w, mode: "insensitive" as const } } }] })) },
    orderBy: [{ isKeyPeople: "desc" }, { lastName: "asc" }], take: limit,
    select: { id: true, firstName: true, lastName: true, title: true, jobCategory: true, country: true, status: true, linkedinUrl: true, account: { select: { id: true, name: true } } },
  });
  const jcLabel = (jc: string) => labelOf(cfg.jc, jc);
  return rows.map((c) => ({ a: { id: c.account.id, n: c.account.name }, p: { id: c.id, fn: c.firstName, ln: c.lastName, ti: c.title, jc: c.jobCategory, jcl: jcLabel(c.jobCategory), kp: isKeyPeopleCategory(c.jobCategory, jcLabel), co: c.country, st: c.status, li: /linkedin\.com\/in\//i.test(c.linkedinUrl), reg: false, met: null, fu: null, rdv: null, cl: false } }));
}
