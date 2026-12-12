import "server-only";
import { getDb } from "../db";
import { norm, notionPageKey, gmailDates, lastContactOf } from "@sbcrm/core";

export interface AccountRow {
  id: string; n: string; r: string; co: string; o: string; t: boolean; d: boolean; st: string; ind: string; crm: string; nba: string; rfp: string; em: number | null; sa: number | null;
  stub: boolean; nc: number; nkp: number; nix: number; /** contacts « RDV confirmé » */ rdv: number; /** contacts approchés (statut ≠ « Pas adressé ») */ touched: number;
  last: string; lastSrc: string; np: number; s: string;
}

type NotionCache = { n?: { d?: string; t?: string; u?: string }[] } | null;

export async function accountsIndex(): Promise<AccountRow[]> {
  const db = getDb();
  const [accounts, cstats, istats] = await Promise.all([
    db.account.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" } }),
    db.$queryRaw<{ account_id: string; n: number; nkp: number; rdv: number; touched: number; gmail: string | null }[]>`
      SELECT account_id, count(*)::int AS n, count(*) FILTER (WHERE is_key_people)::int AS nkp,
             count(*) FILTER (WHERE status = 'RDV confirmé')::int AS rdv, count(*) FILTER (WHERE status <> 'Pas adressé')::int AS touched,
             max((SELECT max(v->>'dt') FROM jsonb_each(coalesce(gmail_meta, '{}'::jsonb)) AS g(k, v))) AS gmail
      FROM contacts WHERE deleted_at IS NULL GROUP BY account_id`,
    db.$queryRaw<{ account_id: string; n: number; last: string | null }[]>`
      SELECT account_id, count(*)::int AS n, to_char(max(date), 'YYYY-MM-DD') AS last FROM interactions WHERE deleted_at IS NULL GROUP BY account_id`,
  ]);
  const cs = new Map(cstats.map((s) => [s.account_id, s])); const is = new Map(istats.map((s) => [s.account_id, s]));
  return accounts.map((a) => {
    const c = cs.get(a.id), i = is.get(a.id);
    const notionDates = ((a.notionNotesCache as NotionCache)?.n ?? []).map((n) => n.d ?? "");
    const last = lastContactOf({ crm: i?.last ? [i.last] : [], notion: notionDates, gmail: c?.gmail ? [c.gmail] : [] });
    return {
      id: a.id, n: a.name, r: a.region, co: a.country, o: a.ownerCode, t: a.isTarget, d: a.isQualified, st: a.status, ind: a.industry, crm: a.crmInPlace, nba: a.nbaTool, rfp: a.rfpTool, em: a.employees, sa: a.fieldReps,
      stub: a.isStub, nc: c?.n ?? 0, nkp: c?.nkp ?? 0, nix: i?.n ?? 0, rdv: c?.rdv ?? 0, touched: c?.touched ?? 0, last: last.date, lastSrc: last.source, np: (a.notionPages as unknown[]).length,
      s: norm(`${a.name} ${a.country} ${a.industry} ${a.crmInPlace} ${a.nbaTool} ${a.rfpTool}`),
    };
  });
}

export type AccountDetail = NonNullable<Awaited<ReturnType<typeof accountDetail>>>;

const words = (x: string) => " " + norm(x).replace(/[^a-z0-9]+/g, " ").trim() + " ";

/**
 * Rattachement d'une note Notion aux contacts du compte (noteMatch de crm.html) : lien manuel, sinon
 * « (Partenaire) » dans le titre = note externe, sinon prénom + nom, sinon prénom seul (sans ambiguïté), sinon nom seul (unique).
 */
export function noteMatch(title: string, accountName: string, contacts: { id: string; firstName: string; lastName: string }[], manual?: string[]): { ids: string[]; partner: string } {
  if (manual) return { ids: manual, partner: "" };
  const pm = /\(([^)]+)\)/.exec(title);
  if (pm && norm(pm[1]) !== norm(accountName)) return { ids: [], partner: pm[1].trim() };
  const t = words(title.replace(/\([^)]*\)/g, " "));
  let hit = contacts.filter((c) => c.firstName && c.lastName && t.includes(words(`${c.firstName} ${c.lastName}`)));
  if (!hit.length) { const by = contacts.filter((c) => c.firstName && norm(c.firstName).length >= 3 && t.includes(words(c.firstName))); if (by.length && new Set(by.map((c) => norm(c.firstName))).size === by.length) hit = by; }
  if (!hit.length) { const by = contacts.filter((c) => c.lastName && norm(c.lastName).length >= 4 && t.includes(words(c.lastName))); if (by.length === 1) hit = by; }
  return { ids: hit.map((c) => c.id), partner: "" };
}

export async function accountDetail(id: string) {
  const db = getDb();
  const a = await db.account.findFirst({
    where: { id, deletedAt: null },
    include: {
      contacts: { where: { deletedAt: null }, orderBy: [{ isKeyPeople: "desc" }, { lastName: "asc" }], select: { callListEntries: { select: { ownerCode: true } }, id: true, firstName: true, lastName: true, title: true, jobCategory: true, status: true, isKeyPeople: true, phone: true, email: true, linkedinUrl: true, badPhones: true, badEmails: true, managerId: true, gmailMeta: true, city: true } },
      interactions: { where: { deletedAt: null }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 200, include: { participants: { include: { contact: { select: { id: true, firstName: true, lastName: true } } } } } },
      eventTracking: { include: { event: true } },
      notionNoteLinks: true,
    },
  });
  if (!a) return null;
  const cache = (a.notionNotesCache as NotionCache)?.n ?? [];
  const linkByKey = new Map(a.notionNoteLinks.map((l) => [l.pageKey, l.contactIds]));
  const nameById = new Map(a.contacts.map((c) => [c.id, `${c.firstName} ${c.lastName}`.trim()]));
  const notes = cache.map((n) => {
    const k = notionPageKey(n.u ?? ""); const title = (n.t ?? "").replace(/<[^>]+>/g, "").trim();
    const m = noteMatch(title, a.name, a.contacts, linkByKey.get(k));
    return { pageKey: k, date: n.d ?? "", title, url: n.u ?? "", contacts: m.ids.map((cid) => ({ id: cid, name: nameById.get(cid) ?? cid })), partner: m.partner };
  }).sort((x, y) => y.date.localeCompare(x.date));
  const ixDates = a.interactions.map((i) => i.date.toISOString().slice(0, 10));
  const last = lastContactOf({ crm: ixDates, notion: notes.map((n) => n.date), gmail: a.contacts.flatMap((c) => gmailDates(c.gmailMeta)) });
  const [summary, eventBrief] = await Promise.all([
    db.aiSummary.findUnique({ where: { entity_entityId_kind: { entity: "account", entityId: a.id, kind: "summary" } } }),
    db.aiSummary.findUnique({ where: { entity_entityId_kind: { entity: "account", entityId: a.id, kind: "event_brief" } } }),
  ]);
  const cstats = await db.$queryRaw<{ contact_id: string; n: number; last: string | null }[]>`
    SELECT p.contact_id, count(*)::int AS n, to_char(max(i.date), 'YYYY-MM-DD') AS last
    FROM interaction_participants p JOIN interactions i ON i.id = p.interaction_id
    WHERE i.account_id = ${a.id} AND i.deleted_at IS NULL GROUP BY p.contact_id`;
  const contactStats: Record<string, { n: number; last: string }> = {};
  for (const s of cstats) contactStats[s.contact_id] = { n: s.n, last: s.last ?? "" };
  return { ...a, notionNotes: notes, last, summary, eventBrief, contactStats };
}

export type FieldValues = Record<"country" | "industry" | "crmInPlace" | "nbaTool" | "rfpTool" | "voiceReporting" | "marketingTool", { value: string; count: number }[]>;

/** Valeurs existantes (avec nombre de comptes) pour les sélecteurs de la fiche compte. */
export async function accountFieldValues(): Promise<FieldValues> {
  const db = getDb();
  const fields = ["country", "industry", "crmInPlace", "nbaTool", "rfpTool", "voiceReporting", "marketingTool"] as const;
  const out = {} as FieldValues;
  await Promise.all(fields.map(async (f) => {
    const g = await db.account.groupBy({ by: [f], where: { deletedAt: null, NOT: { [f]: "" } }, _count: { _all: true } });
    out[f] = g.map((x) => ({ value: x[f] as string, count: x._count._all })).sort((p, q) => q.count - p.count || p.value.localeCompare(q.value, "fr"));
  }));
  return out;
}
