import "server-only";
import { getDb } from "../db";
import { dueState, type DueState, notionPageKey, STATUS_RANK } from "@sbcrm/core";
import { todayISO } from "../format";

export type CallRow = {
  id: string; fn: string; ln: string; ti: string; a: string; an: string; ao: string; st: string; kp: boolean;
  te: string; t2: string; badTe: boolean; em: string; li: string; nt: string;
  callbackDate: string | null; note: string; addedAt: number; sortOrder: number; due: DueState;
  /** origine Outreach : campaign, étape, script, fenêtre, essais */
  origin: { campaignId: string; campaignName: string; step: number; script: string; windowEnd: string | null; maxAttempts: number; attempts: number } | null;
  /** dernier échange (texte) */ lastLine: string;
  /** pour la session : 5 dernières interactions et 3 dernières notes Notion */
  history: { date: string; type: string; text: string }[];
  notion: { date: string; title: string; url: string }[];
};

/**
 * Liste de cold call d'un utilisateur. Ordre : rappels en retard / du jour (par date), puis à appeler
 * (key people d'abord, puis ordre manuel du glisser-déposer), puis planifiés (par date).
 */
export async function callList(owner: string): Promise<CallRow[]> {
  const db = getDb(); const today = todayISO();
  const rows = await db.callListEntry.findMany({
    where: { ownerCode: owner, contact: { deletedAt: null } },
    include: { contact: { include: { account: { select: { id: true, name: true, ownerCode: true, notionNotesCache: true } }, participations: { include: { interaction: { select: { id: true, date: true, type: true, text: true, deletedAt: true, createdAt: true } } } } } } },
  });
  const ids = rows.map((r) => r.contactId);
  const links = ids.length ? await db.notionNoteLink.findMany({ where: { contactIds: { hasSome: ids } } }) : [];
  const out: CallRow[] = rows.map((e) => {
    const c = e.contact;
    const ixs = c.participations.map((p) => p.interaction).filter((i) => !i.deletedAt).sort((a, b) => b.date.getTime() - a.date.getTime() || b.createdAt.getTime() - a.createdAt.getTime());
    const cache = ((c.account.notionNotesCache as { n?: { d?: string; t?: string; u?: string }[] } | null)?.n) ?? [];
    const notion = links.filter((l) => l.accountId === c.accountId && l.contactIds.includes(c.id)).map((l) => { const n = cache.find((x) => notionPageKey(x.u ?? "") === l.pageKey); return { date: n?.d ?? "", title: n?.t ?? "(note Notion)", url: n?.u ?? "" }; }).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
    const d = (x: Date) => x.toISOString().slice(0, 10);
    const first = ixs[0];
    const cb = e.callbackDate ? d(e.callbackDate) : null;
    return {
      id: c.id, fn: c.firstName, ln: c.lastName, ti: c.title, a: c.accountId, an: c.account.name, ao: c.account.ownerCode, st: c.status, kp: c.isKeyPeople,
      te: c.phone, t2: c.phone2, badTe: !!c.phone && c.badPhones.includes(c.phone), em: c.email, li: c.linkedinUrl, nt: c.notes,
      callbackDate: cb, note: e.note, addedAt: e.addedAt.getTime(), sortOrder: e.sortOrder, due: dueState(cb, today),
      origin: e.source === "outreach" ? { campaignId: e.campaignId ?? "", campaignName: e.campaignName, step: e.step ?? 0, script: e.script, windowEnd: e.windowEnd ? d(e.windowEnd) : null, maxAttempts: e.maxAttempts ?? 3, attempts: e.attempts } : null,
      lastLine: first ? `${d(first.date).split("-").reverse().join("/")} · ${first.type}${first.text ? " · " + first.text : ""}` : "Jamais contacté",
      history: ixs.slice(0, 5).map((i) => ({ date: d(i.date), type: i.type, text: i.text })), notion,
    };
  });
  const dueKey = (r: CallRow) => r.callbackDate ?? "";
  return out.sort((x, y) => {
    const kx = dueKey(x), ky = dueKey(y);
    if (kx && ky) return kx.localeCompare(ky);
    if (kx) return x.due === "later" ? 1 : -1;
    if (ky) return y.due === "later" ? -1 : 1;
    return Number(y.kp) - Number(x.kp) || x.sortOrder - y.sortOrder || x.addedAt - y.addedAt;
  });
}

/** Appels loggués par un utilisateur sur les 7 derniers jours. */
export async function weekStats(owner: string): Promise<{ calls: number; rdv: number }> {
  const since = new Date(Date.now() - 6 * 864e5);
  const ix = await getDb().interaction.findMany({ where: { type: "Call", authorCode: owner, deletedAt: null, date: { gte: since } }, select: { callOutcome: true, secondMeetingDate: true } });
  return { calls: ix.length, rdv: ix.filter((x) => x.callOutcome === "rdv" || !!x.secondMeetingDate).length };
}

/** « Chasse » : key people à adresser, compte par compte (statut pas encore en RDV, absents de la liste d'appels). */
export type HuntAccount = { id: string; name: string; status: string; owner: string; contacts: { id: string; fn: string; ln: string; ti: string; st: string; te: string; em: string; inList: boolean }[] };
export async function huntList(owner: string): Promise<{ accounts: HuntAccount[]; total: number; never: number }> {
  const db = getDb();
  const [rows, inList] = await Promise.all([
    db.contact.findMany({ where: { deletedAt: null, isKeyPeople: true, status: { notIn: ["RDV confirmé", "Ok pour RDV", "Not interested", "Dead"] }, account: { deletedAt: null, ownerCode: owner } }, select: { id: true, firstName: true, lastName: true, title: true, status: true, phone: true, email: true, accountId: true, account: { select: { name: true, status: true, ownerCode: true } } }, orderBy: [{ account: { name: "asc" } }, { lastName: "asc" }] }),
    db.callListEntry.findMany({ where: { ownerCode: owner }, select: { contactId: true } }),
  ]);
  const listed = new Set(inList.map((e) => e.contactId));
  const by = new Map<string, HuntAccount>();
  for (const c of rows) {
    let a = by.get(c.accountId);
    if (!a) { a = { id: c.accountId, name: c.account.name, status: c.account.status, owner: c.account.ownerCode, contacts: [] }; by.set(c.accountId, a); }
    a.contacts.push({ id: c.id, fn: c.firstName, ln: c.lastName, ti: c.title, st: c.status, te: c.phone, em: c.email, inList: listed.has(c.id) });
  }
  const accounts = [...by.values()].sort((x, y) => y.contacts.filter((c) => !c.inList).length - x.contacts.filter((c) => !c.inList).length || (STATUS_RANK[y.status] ?? 0) - (STATUS_RANK[x.status] ?? 0) || x.name.localeCompare(y.name, "fr"));
  const open = rows.filter((c) => !listed.has(c.id));
  return { accounts, total: open.length, never: open.filter((c) => c.status === "Pas adressé").length };
}

/** Nombre de contacts à appeler dans ma liste (badge de l'onglet Chasse). */
export async function callListCount(owner: string): Promise<number> {
  return getDb().callListEntry.count({ where: { ownerCode: owner, contact: { deletedAt: null } } });
}
