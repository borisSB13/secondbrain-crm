import "server-only";
import { getDb } from "../db";
import { callSettings, dueState, type DueState, type CallSettings, CALL_REACHED, type CallOutcome, notionPageKey } from "@sbcrm/core";
import { todayISO } from "../format";

export type CallRow = {
  id: string; fn: string; ln: string; ti: string; a: string; an: string; ao: string; st: string; kp: boolean;
  te: string; t2: string; badTe: boolean; em: string; li: string; nt: string;
  callbackDate: string | null; note: string; addedAt: number; due: DueState;
  /** dernier échange (texte) */ lastLine: string;
  /** pour la session : 5 dernières interactions et 3 dernières notes Notion */
  history: { date: string; type: string; text: string }[];
  notion: { date: string; title: string; url: string }[];
};

export async function getCallSettings(): Promise<CallSettings> {
  const s = await getDb().appSetting.findUnique({ where: { key: "call" } });
  return callSettings(s?.value);
}

/** Liste de cold call d'un utilisateur, triée par urgence (sortedCalls de crm.html). */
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
      callbackDate: cb, note: e.note, addedAt: e.addedAt.getTime(), due: dueState(cb, today),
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
    return x.addedAt - y.addedAt;
  });
}

/** Appels loggués par un utilisateur sur les 7 derniers jours. */
export async function weekStats(owner: string): Promise<{ calls: number; rdv: number }> {
  const since = new Date(Date.now() - 6 * 864e5);
  const ix = await getDb().interaction.findMany({ where: { type: "Call", authorCode: owner, deletedAt: null, date: { gte: since } }, select: { callOutcome: true, secondMeetingDate: true } });
  return { calls: ix.length, rdv: ix.filter((x) => x.callOutcome === "rdv" || !!x.secondMeetingDate).length };
}

export type CallStats = {
  period: string; n: number; contacts: number; reached: number; known: number; rdv1: number; rdv2: number;
  outcomes: { k: string; n: number }[]; weeks: { w: string; n: number; r: number }[]; who: { o: string; n: number; r: number; d: number }[];
  flagged: number; late: number;
};

/** Statistiques cold call (coldCallCard de crm.html). period : 7 | 30 | 90 | all. */
export async function callStats(period: string, owner: string): Promise<CallStats> {
  const db = getDb(); const today = todayISO();
  const from = period === "all" ? undefined : new Date(Date.now() - (Number(period) - 1) * 864e5);
  const [calls, flagged] = await Promise.all([
    db.interaction.findMany({ where: { type: "Call", deletedAt: null, ...(from ? { date: { gte: from } } : {}) }, select: { date: true, callOutcome: true, secondMeetingDate: true, authorCode: true, participants: { where: { isPrimary: true }, select: { contactId: true } } } }),
    db.callListEntry.findMany({ where: { ownerCode: owner, contact: { deletedAt: null } }, select: { callbackDate: true } }),
  ]);
  const isRdv = (x: { callOutcome: string | null; secondMeetingDate: Date | null }) => x.callOutcome === "rdv" || !!x.secondMeetingDate;
  const oc = (k: string) => calls.filter((x) => (x.callOutcome ?? "") === k).length;
  const weekOf = (d: Date) => { const x = new Date(d); const day = (x.getUTCDay() + 6) % 7; x.setUTCDate(x.getUTCDate() - day); return x.toISOString().slice(0, 10); };
  const weeks: string[] = []; for (let i = 7; i >= 0; i--) weeks.push(weekOf(new Date(Date.now() - 7 * i * 864e5)));
  const wc = new Map(weeks.map((w) => [w, { w, n: 0, r: 0 }]));
  const all = from ? await db.interaction.findMany({ where: { type: "Call", deletedAt: null, date: { gte: new Date(weeks[0] + "T00:00:00Z") } }, select: { date: true, callOutcome: true, secondMeetingDate: true } }) : calls;
  for (const x of all) { const w = wc.get(weekOf(x.date)); if (w) { w.n++; if (isRdv(x)) w.r++; } }
  return {
    period, n: calls.length, contacts: new Set(calls.map((x) => x.participants[0]?.contactId)).size,
    reached: calls.filter((x) => CALL_REACHED.has((x.callOutcome ?? "") as CallOutcome)).length, known: calls.filter((x) => x.callOutcome).length,
    rdv1: oc("rdv"), rdv2: calls.filter((x) => x.callOutcome !== "rdv" && !!x.secondMeetingDate).length,
    outcomes: ["rdv", "disc", "int", "cb", "nr", "no", "bad", ""].map((k) => ({ k, n: oc(k) })).filter((r) => r.n),
    weeks: [...wc.values()],
    who: ["BL", "PM"].map((o) => { const L = calls.filter((x) => x.authorCode === o); return { o, n: L.length, r: L.filter((x) => CALL_REACHED.has((x.callOutcome ?? "") as CallOutcome)).length, d: L.filter(isRdv).length }; }).filter((x) => x.n),
    flagged: flagged.length, late: flagged.filter((f) => f.callbackDate && f.callbackDate.toISOString().slice(0, 10) < today).length,
  };
}
