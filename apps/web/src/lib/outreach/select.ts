import "server-only";
import { getDb } from "@/lib/db";
import { lastContactOf, gmailDates, notionPageKey, type OutreachCriteria } from "@sbcrm/core";
import { notionByContact } from "@/lib/queries/contacts";
import { outreachSettings } from "./settings";

export type SelectRow = {
  id: string; fn: string; ln: string; ti: string; a: string; an: string; ao: string; co: string; st: string; ast: string; jc: string; kp: boolean;
  em: boolean; li: boolean; last: string; lastSrc: string; manual: boolean;
};
export type SelectExclusion = { id: string; name: string; reason: string };
export type Selection = { rows: SelectRow[]; excluded: SelectExclusion[]; total: number };

const STOP_ACCOUNT = new Set(["3. Pipe", "4. Customer", "5. Customer"]);
const monthsAgo = (n: number) => { const d = new Date(); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 10); };

/**
 * Sélection des prospects d'une campaign : tous les critères cochés doivent être remplis (ET), puis contacts ajoutés
 * à la main. « Contacté » s'appuie sur le dernier échange du CRM (interactions, cold calls, Gmail, notes Notion, campaigns).
 * Les exclus d'office sont renvoyés avec la raison (non modifiables) ; les décochés (`excludedIds`) sont retirés.
 */
export async function selectProspects(c: OutreachCriteria, opts: { campaignId?: string } = {}): Promise<Selection> {
  const db = getDb(); const settings = await outreachSettings();
  const where: Record<string, unknown> = { deletedAt: null, account: { deletedAt: null } };
  const acc: Record<string, unknown> = { deletedAt: null };
  if (c.accountIds?.length) where.accountId = { in: c.accountIds };
  if (c.countries?.length) acc.country = { in: c.countries };
  if (c.accountStatuses?.length) acc.status = { in: c.accountStatuses };
  if (c.industries?.length) acc.industry = { in: c.industries };
  if (c.keyPeople) where.isKeyPeople = true;
  if (c.jobCategories?.length) where.jobCategory = { in: c.jobCategories };
  if (c.owners?.length) acc.ownerCode = { in: c.owners };
  if (c.contactStatuses?.length) where.status = { in: c.contactStatuses };
  where.account = acc;
  if (c.eventId) {
    const p = c.participation ?? "all";
    const ev: Record<string, unknown> = { eventId: c.eventId };
    if (p === "met") ev.met = { not: null }; else if (p === "notmet") ev.met = { equals: null }; else if (p === "attended") ev.participation = "attended"; else if (p === "noshow") ev.participation = "noshow"; else if (p === "registered") ev.participation = { in: ["registered", "attended", "noshow"] };
    where.contactEvents = { some: ev };
  }
  const hasCriteria = !!(c.eventId || c.accountIds?.length || c.countries?.length || c.accountStatuses?.length || c.industries?.length || c.keyPeople || c.jobCategories?.length || c.owners?.length || c.contactStatuses?.length || (c.lastContact && c.lastContact !== "any"));
  const manual = new Set(c.manualIds ?? []);
  const ids = new Set<string>();
  const sel = { id: true, firstName: true, lastName: true, title: true, accountId: true, country: true, status: true, jobCategory: true, isKeyPeople: true, email: true, linkedinUrl: true, doNotContact: true, gmailMeta: true, account: { select: { name: true, ownerCode: true, status: true, country: true } } } as const;
  const found = hasCriteria ? await db.contact.findMany({ where, select: sel, take: 5000 }) : [];
  for (const f of found) ids.add(f.id);
  const extra = [...manual].filter((id) => !ids.has(id));
  const manualRows = extra.length ? await db.contact.findMany({ where: { id: { in: extra }, deletedAt: null }, select: sel }) : [];
  const all = [...found, ...manualRows];
  if (!all.length) return { rows: [], excluded: [], total: 0 };
  const cids = all.map((x) => x.id);
  // dernier échange : interactions + notes Notion + Gmail
  const [stats, linkedIx, active, recent] = await Promise.all([
    db.$queryRaw<{ contact_id: string; last: string | null }[]>`SELECT p.contact_id, to_char(max(i.date), 'YYYY-MM-DD') AS last FROM interaction_participants p JOIN interactions i ON i.id = p.interaction_id AND i.deleted_at IS NULL WHERE p.contact_id = ANY(${cids}) GROUP BY p.contact_id`,
    db.interaction.findMany({ where: { notionUrl: { not: "" }, deletedAt: null }, select: { notionUrl: true } }),
    db.outreachProspect.findMany({ where: { contactId: { in: cids }, state: { in: ["active", "task", "paused"] }, ...(opts.campaignId ? { campaignId: { not: opts.campaignId } } : {}) }, select: { contactId: true, campaign: { select: { name: true } } } }),
    db.outreachSend.findMany({ where: { status: "sent", sentAt: { gte: new Date(Date.now() - settings.reenrollDays * 86400000) }, prospect: { contactId: { in: cids }, ...(opts.campaignId ? { campaignId: { not: opts.campaignId } } : {}) } }, select: { prospect: { select: { contactId: true } } } }),
  ]);
  const notion = await notionByContact(new Set(linkedIx.map((i) => notionPageKey(i.notionUrl))));
  const lastBy = new Map(stats.map((s) => [s.contact_id, s.last]));
  const activeBy = new Map(active.map((a) => [a.contactId, a.campaign.name]));
  const recentSet = new Set(recent.map((r) => r.prospect.contactId));
  const cutoff = c.lastContact === "never_or_months" ? monthsAgo(c.months ?? 6) : null;
  const excludedIds = new Set(c.excludedIds ?? []);
  const rows: SelectRow[] = []; const excluded: SelectExclusion[] = [];
  for (const x of all) {
    const name = `${x.firstName} ${x.lastName}`.trim();
    const last = lastContactOf({ crm: lastBy.get(x.id) ? [lastBy.get(x.id)!] : [], notion: notion.get(x.id) ?? [], gmail: gmailDates(x.gmailMeta) });
    const isManual = manual.has(x.id);
    // critère « dernier échange » (ne s'applique pas aux ajouts à la main)
    if (!isManual && c.lastContact === "never" && last.date) continue;
    if (!isManual && cutoff && last.date && last.date >= cutoff) continue;
    const why = x.doNotContact ? "ne plus contacter" : STOP_ACCOUNT.has(x.account.status) ? `compte en ${x.account.status}` : activeBy.has(x.id) ? `déjà dans « ${activeBy.get(x.id)} »` : recentSet.has(x.id) ? `contacté par une campaign il y a moins de ${settings.reenrollDays} j` : !x.email && !x.linkedinUrl ? "ni email ni LinkedIn" : "";
    if (why) { excluded.push({ id: x.id, name: `${name} · ${x.account.name}`, reason: why }); continue; }
    if (excludedIds.has(x.id)) continue;
    rows.push({ id: x.id, fn: x.firstName, ln: x.lastName, ti: x.title, a: x.accountId, an: x.account.name, ao: x.account.ownerCode, co: x.country || x.account.country, st: x.status, ast: x.account.status, jc: x.jobCategory, kp: x.isKeyPeople, em: !!x.email, li: !!x.linkedinUrl, last: last.date, lastSrc: last.source, manual: isManual });
  }
  rows.sort((p, q) => Number(q.manual) - Number(p.manual) || p.an.localeCompare(q.an, "fr") || p.ln.localeCompare(q.ln, "fr"));
  return { rows, excluded, total: rows.length };
}

/** Valeurs proposées par les listes de critères (pays, industries, statuts, catégories de poste, comptes). */
export async function selectionFacets() {
  const db = getDb();
  const [countries, industries, accounts] = await Promise.all([
    db.account.groupBy({ by: ["country"], where: { deletedAt: null, country: { not: "" } }, _count: { _all: true }, orderBy: { _count: { country: "desc" } } }),
    db.account.groupBy({ by: ["industry"], where: { deletedAt: null, industry: { not: "" } }, _count: { _all: true }, orderBy: { _count: { industry: "desc" } } }),
    db.account.findMany({ where: { deletedAt: null }, select: { id: true, name: true, _count: { select: { contacts: { where: { deletedAt: null, isKeyPeople: true } } } } }, orderBy: { name: "asc" } }),
  ]);
  return { countries: countries.map((x) => ({ value: x.country, count: x._count._all })), industries: industries.map((x) => ({ value: x.industry, count: x._count._all })), accounts: accounts.map((a) => ({ id: a.id, name: a.name, kp: a._count.contacts })) };
}
