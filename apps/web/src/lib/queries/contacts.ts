import "server-only";
import { getDb } from "../db";
import { Prisma } from "@sbcrm/db";
import { gmailDates, gmailThreadCount, lastContactOf, notionPageKey, norm } from "@sbcrm/core";

/** Ligne compacte de la liste des contacts (chargée en bloc côté client, filtrée en mémoire). */
export interface ContactRow {
  id: string; fn: string; ln: string; ti: string; a: string; an: string; st: string; jc: string; ap: string; q: string;
  co: string; ci: string; cp: string; kp: boolean; ev: string[];
  /** téléphone (n° principal, sinon secondaire), email, URL LinkedIn ("" si absent) et industrie du compte */ te: string; em: string; li: string; ind: string;
  badTe: boolean; badEm: boolean; mgr: string | null; ao: string; imp: string | null;
  /** codes des utilisateurs qui ont ce contact dans leur liste de cold call */ cl: string[];
  /** dernier contact (AAAA-MM-JJ) et source : CRM | Notion | Gmail */
  last: string; lastSrc: string; /** nb interactions (CRM + Gmail + Notion) */ nix: number;
  /** texte de recherche normalisé */ s: string;
}

type NotionCache = { n?: { d?: string; t?: string; u?: string }[] } | null;

/** Notes Notion rattachées à chaque contact (via notion_note_links + cache du compte), hors notes déjà liées à une interaction. */
export async function notionByContact(linkedUrls: Set<string>): Promise<Map<string, string[]>> {
  const db = getDb();
  const [links, accounts] = await Promise.all([
    db.notionNoteLink.findMany({ select: { accountId: true, pageKey: true, contactIds: true } }),
    db.account.findMany({ where: { notionNotesCache: { not: Prisma.DbNull } }, select: { id: true, notionNotesCache: true } }),
  ]);
  const dateByKey = new Map<string, string>();
  for (const a of accounts) for (const n of (a.notionNotesCache as NotionCache)?.n ?? []) { const k = notionPageKey(n.u ?? ""); if (k && n.d) dateByKey.set(`${a.id}|${k}`, n.d); }
  const out = new Map<string, string[]>();
  for (const l of links) {
    if (linkedUrls.has(l.pageKey)) continue;
    const d = dateByKey.get(`${l.accountId}|${l.pageKey}`) ?? "";
    for (const cid of l.contactIds) (out.get(cid) ?? out.set(cid, []).get(cid)!).push(d);
  }
  return out;
}

export async function contactsIndex(): Promise<ContactRow[]> {
  const db = getDb();
  const [contacts, stats, events, callLists] = await Promise.all([
    db.contact.findMany({
      where: { deletedAt: null },
      select: { id: true, firstName: true, lastName: true, title: true, accountId: true, status: true, jobCategory: true, approachChannel: true, approachedBy: true, country: true, city: true, campaign: true, isKeyPeople: true, phone: true, phone2: true, email: true, linkedinUrl: true, badPhones: true, badEmails: true, managerId: true, importMeta: true, gmailMeta: true, searchText: true, account: { select: { name: true, ownerCode: true, industry: true } } },
    }),
    db.$queryRaw<{ contact_id: string; n: number; last: string | null }[]>`
      SELECT p.contact_id, count(*)::int AS n, to_char(max(i.date), 'YYYY-MM-DD') AS last
      FROM interaction_participants p JOIN interactions i ON i.id = p.interaction_id AND i.deleted_at IS NULL
      GROUP BY p.contact_id`,
    db.contactEvent.findMany({ select: { contactId: true, eventId: true } }),
    db.callListEntry.findMany({ select: { contactId: true, ownerCode: true } }),
  ]);
  const linkedUrls = new Set((await db.interaction.findMany({ where: { notionUrl: { not: "" }, deletedAt: null }, select: { notionUrl: true } })).map((i) => notionPageKey(i.notionUrl)));
  const notion = await notionByContact(linkedUrls);
  const statByC = new Map(stats.map((s) => [s.contact_id, s]));
  const evByC = new Map<string, string[]>();
  for (const e of events) (evByC.get(e.contactId) ?? evByC.set(e.contactId, []).get(e.contactId)!).push(e.eventId);
  const clByC = new Map<string, string[]>();
  for (const e of callLists) (clByC.get(e.contactId) ?? clByC.set(e.contactId, []).get(e.contactId)!).push(e.ownerCode);
  return contacts.map((c) => {
    const st = statByC.get(c.id); const nd = notion.get(c.id) ?? [];
    const last = lastContactOf({ crm: st?.last ? [st.last] : [], notion: nd, gmail: gmailDates(c.gmailMeta) });
    const imp = (c.importMeta as { importedAt?: number } | null)?.importedAt;
    return {
      id: c.id, fn: c.firstName, ln: c.lastName, ti: c.title, a: c.accountId, an: c.account.name, st: c.status, jc: c.jobCategory, ap: c.approachChannel, q: c.approachedBy,
      co: c.country, ci: c.city, cp: c.campaign, kp: c.isKeyPeople, ev: evByC.get(c.id) ?? [], te: c.phone || c.phone2, em: c.email, li: c.linkedinUrl, ind: c.account.industry,
      badTe: c.badPhones.length > 0, badEm: c.badEmails.length > 0, mgr: c.managerId, ao: c.account.ownerCode, cl: clByC.get(c.id) ?? [],
      imp: imp ? new Date(imp).toISOString().slice(0, 10) : null,
      last: last.date, lastSrc: last.source, nix: (st?.n ?? 0) + gmailThreadCount(c.gmailMeta) + nd.length,
      s: c.searchText || norm(`${c.firstName} ${c.lastName} ${c.email} ${c.title} ${c.account.name}`),
    };
  });
}

export type ContactDetail = NonNullable<Awaited<ReturnType<typeof contactDetail>>>;

export async function contactDetail(id: string) {
  const db = getDb();
  const c = await db.contact.findFirst({
    where: { id, deletedAt: null },
    include: {
      account: { select: { id: true, name: true, ownerCode: true, status: true, country: true, notionNotesCache: true } },
      manager: { select: { id: true, firstName: true, lastName: true, title: true } },
      reports: { where: { deletedAt: null }, select: { id: true, firstName: true, lastName: true, title: true } },
      contactEvents: { include: { event: true } },
      callListEntries: true,
      participations: { include: { interaction: { include: { participants: { include: { contact: { select: { id: true, firstName: true, lastName: true } } } } } } } },
    },
  });
  if (!c) return null;
  const interactions = c.participations.map((p) => p.interaction).filter((i) => !i.deletedAt).sort((a, b) => b.date.getTime() - a.date.getTime() || b.createdAt.getTime() - a.createdAt.getTime());
  const linked = new Set(interactions.map((i) => notionPageKey(i.notionUrl)).filter(Boolean));
  const links = await db.notionNoteLink.findMany({ where: { accountId: c.accountId, contactIds: { has: c.id } } });
  const cache = (c.account.notionNotesCache as NotionCache)?.n ?? [];
  const notes = links.filter((l) => !linked.has(l.pageKey)).map((l) => { const n = cache.find((x) => notionPageKey(x.u ?? "") === l.pageKey); return { pageKey: l.pageKey, date: n?.d ?? "", title: n?.t ?? "(note Notion)", url: n?.u ?? "" }; });
  const gmail = Object.entries((c.gmailMeta as Record<string, { by?: string; dir?: string; dt?: string; n?: number; s?: string } | null>) ?? {}).filter(([, v]) => v).map(([k, v]) => ({ key: k, threadId: k.slice(k.indexOf("_") + 1), by: v!.by ?? "", dir: v!.dir ?? "", date: v!.dt ?? "", n: v!.n ?? 1, subject: v!.s ?? "" }));
  const seenThreads = new Set<string>();
  const gmailUniq = gmail.filter((g) => !seenThreads.has(g.threadId) && seenThreads.add(g.threadId));
  const last = lastContactOf({ crm: interactions.map((i) => i.date.toISOString().slice(0, 10)), notion: notes.map((n) => n.date), gmail: gmailUniq.map((g) => g.date) });
  const aiSummary = await db.aiSummary.findUnique({ where: { entity_entityId_kind: { entity: "contact", entityId: c.id, kind: "summary" } } });
  return { ...c, interactions, notionNotes: notes, gmail: gmailUniq, last, aiSummary };
}

/** Collègues du même compte (pour le sélecteur de participants et l'organigramme). */
export async function accountColleagues(accountId: string) {
  return getDb().contact.findMany({ where: { accountId, deletedAt: null }, orderBy: [{ isKeyPeople: "desc" }, { lastName: "asc" }], select: { id: true, firstName: true, lastName: true, title: true, jobCategory: true, isKeyPeople: true, managerId: true, status: true } });
}
