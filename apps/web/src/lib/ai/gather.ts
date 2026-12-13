import "server-only";
import { getDb } from "../db";
import { getConfig, labelOf, type AppConfig } from "../config";
import { ownerName } from "../format";
import { readNotionPages } from "../notion/pages";
import { fullName, notePlain, notionPageKey, metInfo, CALL_OUTCOMES, EVENT_OUTCOMES, type Met } from "@sbcrm/core";
import {
  CONTACT_SUMMARY_LIMITS, ACCOUNT_SUMMARY_LIMITS, EVENT_BRIEF_LIMITS, SUGGESTIONS_LIMITS, NOTE_CONTEXT_LIMITS, SUG_FIELD_KEYS,
  type ContactSummaryInput, type AccountSummaryInput, type EventBriefInput, type SuggestionsInput, type NoteContextInput, type AccountFields, type IxLine, type OrgPerson, type SugField,
} from "@sbcrm/ai";

/** Collecte des données CRM + Notion pour chaque usage IA (brief §6.2). Retourne aussi les compteurs n / nn affichés sous la synthèse. */

type NotionCache = { n?: { d?: string; t?: string; u?: string }[] } | null;
type IxRow = { date: Date; type: string; text: string; title?: string; body?: string; callOutcome: string | null; secondMeetingDate: Date | null; authorCode: string; notionUrl: string; participants: { isPrimary: boolean; contact: { firstName: string; lastName: string } }[] };

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "");
const outcomeLabel = (type: string, oc: string | null) => (oc && oc in CALL_OUTCOMES ? CALL_OUTCOMES[oc as keyof typeof CALL_OUTCOMES].label : "");

function ixLine(i: IxRow): IxLine {
  const prim = i.participants.find((p) => p.isPrimary) ?? i.participants[0];
  return { date: iso(i.date), type: i.type, outcomeLabel: outcomeLabel(i.type, i.callOutcome), secondMeetingDate: iso(i.secondMeetingDate) || undefined, contactName: prim ? fullName(prim.contact) : undefined, byName: i.authorCode ? ownerName(i.authorCode) : undefined, text: i.body ? `${i.title || i.text}\n${notePlain(i.body, 3500)}` : i.text };
}

function accountFields(a: { name: string; status: string; ownerCode: string; region: string; country: string; industry: string; employees: number | null; fieldReps: number | null; crmInPlace: string; nbaTool: string; rfpTool: string; voiceReporting: string; marketingTool: string; notes: string }, cfg: AppConfig): AccountFields {
  return { name: a.name, statusLabel: labelOf(cfg.acc, a.status), ownerName: ownerName(a.ownerCode), region: a.region, country: a.country, industry: a.industry, employees: a.employees?.toString() ?? "", reps: a.fieldReps?.toString() ?? "", crm: a.crmInPlace, nba: a.nbaTool, rfp: a.rfpTool, vr: a.voiceReporting, mk: a.marketingTool, notes: a.notes };
}

/** Notes Notion du compte (cache), de la plus récente à la plus ancienne. */
function accountNoteUrls(cache: NotionCache): string[] {
  return ((cache?.n ?? []).slice().sort((x, y) => (y.d ?? "").localeCompare(x.d ?? ""))).map((n) => n.u ?? "").filter(Boolean);
}
const pageUrls = (np: unknown) => (Array.isArray(np) ? (np as { url?: string; u?: string }[]).map((p) => p.url ?? p.u ?? "").filter(Boolean) : []);

const ixInclude = { participants: { include: { contact: { select: { firstName: true, lastName: true } } } } } as const;

export async function contactSummaryInput(contactId: string): Promise<{ input: ContactSummaryInput; n: number; nn: number } | null> {
  const db = getDb(); const cfg = await getConfig();
  const c = await db.contact.findFirst({ where: { id: contactId, deletedAt: null }, include: { account: true, contactEvents: { include: { event: true } }, participations: { include: { interaction: { include: ixInclude } } } } });
  if (!c) return null;
  const ixs = c.participations.map((p) => p.interaction).filter((i) => !i.deletedAt).sort((a, b) => b.date.getTime() - a.date.getTime());
  const links = await db.notionNoteLink.findMany({ where: { accountId: c.accountId, contactIds: { has: c.id } } });
  const cache = c.account.notionNotesCache as NotionCache;
  const byKey = new Map((cache?.n ?? []).map((n) => [notionPageKey(n.u ?? ""), n]));
  const urls = new Set<string>();
  for (const i of ixs) if (i.notionUrl) urls.add(i.notionUrl);
  for (const l of links) { const n = byKey.get(l.pageKey); if (n?.u) urls.add(n.u); }
  const sortedUrls = [...urls].sort((x, y) => ((byKey.get(notionPageKey(y))?.d ?? "")).localeCompare(byKey.get(notionPageKey(x))?.d ?? ""));
  const notionNotes = await readNotionPages(sortedUrls, CONTACT_SUMMARY_LIMITS.notes, CONTACT_SUMMARY_LIMITS.charsPerNote);
  const encounters = c.contactEvents.filter((e) => e.met && typeof e.met === "object").map((e) => { const m = e.met as Met; return { date: m.at ? iso(new Date(m.at)) : "", outcomeLabel: m.oc && m.oc in EVENT_OUTCOMES ? EVENT_OUTCOMES[m.oc as keyof typeof EVENT_OUTCOMES] : "rencontre", note: m.nt ?? "" }; });
  const input: ContactSummaryInput = {
    contact: { name: fullName(c), title: c.title, statusLabel: labelOf(cfg.ct, c.status), categoryLabel: c.jobCategory ? labelOf(cfg.jc, c.jobCategory) : "", channelLabel: c.approachChannel ? labelOf(cfg.ap, c.approachChannel) : "", eventLabels: c.contactEvents.map((e) => e.event.label), country: c.country, notes: c.notes },
    account: { name: c.account.name, industry: c.account.industry, crm: c.account.crmInPlace },
    encounters, interactions: ixs.map(ixLine), notionNotes,
  };
  return { input, n: ixs.length, nn: sortedUrls.length };
}

async function accountBase(accountId: string) {
  const db = getDb(); const cfg = await getConfig();
  const a = await db.account.findFirst({ where: { id: accountId, deletedAt: null }, include: { contacts: { where: { deletedAt: null }, include: { participations: { select: { interactionId: true, interaction: { select: { deletedAt: true, type: true, date: true, authorCode: true, notionUrl: true } } } } } }, interactions: { where: { deletedAt: null }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 200, include: ixInclude }, notionNoteLinks: true } });
  if (!a) return null;
  return { db, cfg, a, noteUrls: accountNoteUrls(a.notionNotesCache as NotionCache), pages: pageUrls(a.notionPages) };
}

export async function accountSummaryInput(accountId: string): Promise<{ input: AccountSummaryInput; n: number; nn: number } | null> {
  const b = await accountBase(accountId); if (!b) return null;
  const { a, cfg } = b;
  const [pages, notes] = await Promise.all([readNotionPages(b.pages, ACCOUNT_SUMMARY_LIMITS.pages, ACCOUNT_SUMMARY_LIMITS.charsPerPage), readNotionPages(b.noteUrls, ACCOUNT_SUMMARY_LIMITS.notes, ACCOUNT_SUMMARY_LIMITS.charsPerNote)]);
  const engaged = a.contacts.map((c) => ({ c, nIx: c.participations.filter((p) => !p.interaction.deletedAt).length })).filter(({ c, nIx }) => nIx || ["RDV confirmé", "Ok pour RDV"].includes(c.status)).map(({ c, nIx }) => ({ name: fullName(c), title: c.title, statusLabel: labelOf(cfg.ct, c.status), nIx }));
  const input: AccountSummaryInput = { account: accountFields(a, cfg), contactsTotal: a.contacts.length, engaged, interactions: a.interactions.map(ixLine), pages, notes };
  return { input, n: a.interactions.length, nn: b.noteUrls.length };
}

export async function eventBriefInput(accountId: string): Promise<{ input: EventBriefInput; n: number; nn: number } | null> {
  const b = await accountBase(accountId); if (!b) return null;
  const { a, cfg } = b;
  const [pages, notes] = await Promise.all([readNotionPages(b.pages, EVENT_BRIEF_LIMITS.pages, EVENT_BRIEF_LIMITS.charsPerPage), readNotionPages(b.noteUrls, EVENT_BRIEF_LIMITS.notes, EVENT_BRIEF_LIMITS.charsPerNote)]);
  const notesBy = new Map<string, Set<string>>();
  for (const l of a.notionNoteLinks) for (const cid of l.contactIds) (notesBy.get(cid) ?? notesBy.set(cid, new Set()).get(cid)!).add(l.pageKey);
  const met = a.contacts.map((c) => {
    const live = c.participations.filter((p) => !p.interaction.deletedAt);
    for (const p of live) if (p.interaction.notionUrl) (notesBy.get(c.id) ?? notesBy.set(c.id, new Set()).get(c.id)!).add(notionPageKey(p.interaction.notionUrl));
    const rdvDates = live.filter((p) => p.interaction.type === "RDV").map((p) => ({ date: iso(p.interaction.date), by: p.interaction.authorCode }));
    const m = metInfo({ rdvDates, notionNotes: notesBy.get(c.id)?.size ?? 0, status: c.status, accountOwner: a.ownerCode });
    return m ? { name: fullName(c), title: c.title, why: m.why.map((w, k) => (k === 0 && m.rdvDate && m.who.length ? `${w} (${m.who.map(ownerName).join(" + ")})` : w)) } : null;
  }).filter((x): x is NonNullable<typeof x> => Boolean(x));
  const input: EventBriefInput = { account: accountFields(a, cfg), met, interactions: a.interactions.map(ixLine), pages, notes };
  return { input, n: a.interactions.length, nn: b.noteUrls.length };
}

/** Valeurs déjà utilisées dans le CRM par champ, les plus fréquentes d'abord (`fpkVals`). */
async function knownFieldValues(): Promise<Partial<Record<SugField, string[]>>> {
  const rows = await getDb().account.findMany({ where: { deletedAt: null }, select: { crmInPlace: true, nbaTool: true, rfpTool: true, voiceReporting: true, marketingTool: true } });
  const cols: Record<Exclude<SugField, "sa">, keyof (typeof rows)[number]> = { crm: "crmInPlace", nba: "nbaTool", rfp: "rfpTool", vr: "voiceReporting", mk: "marketingTool" };
  const out: Partial<Record<SugField, string[]>> = {};
  for (const [f, col] of Object.entries(cols) as [SugField, keyof (typeof rows)[number]][]) {
    const cnt = new Map<string, number>();
    for (const r of rows) { const v = String(r[col] ?? "").trim(); if (v) cnt.set(v, (cnt.get(v) ?? 0) + 1); }
    out[f] = [...cnt.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], "fr")).map((x) => x[0]);
  }
  return out;
}

export function currentSugValues(a: { fieldReps: number | null; crmInPlace: string; nbaTool: string; rfpTool: string; voiceReporting: string; marketingTool: string }): Record<SugField, string> {
  return { sa: a.fieldReps?.toString() ?? "", crm: a.crmInPlace, nba: a.nbaTool, rfp: a.rfpTool, vr: a.voiceReporting, mk: a.marketingTool };
}

export async function suggestionsInput(accountId: string): Promise<{ input: SuggestionsInput } | null> {
  const b = await accountBase(accountId); if (!b) return null;
  const { a } = b;
  const [pages, notes, knownValues] = await Promise.all([readNotionPages(b.pages, SUGGESTIONS_LIMITS.pages, SUGGESTIONS_LIMITS.charsPerPage), readNotionPages(b.noteUrls, SUGGESTIONS_LIMITS.notes, SUGGESTIONS_LIMITS.charsPerNote), knownFieldValues()]);
  const input: SuggestionsInput = {
    account: { name: a.name, current: currentSugValues(a), notes: a.notes },
    knownValues,
    contactNotes: a.contacts.filter((c) => c.notes.trim()).map((c) => ({ name: fullName(c), title: c.title, notes: c.notes })),
    interactions: a.interactions.filter((i) => i.text.trim()).map((i) => { const l = ixLine(i); return { date: l.date, type: l.type, contactName: l.contactName, text: i.text }; }),
    pages, notes,
  };
  void SUG_FIELD_KEYS;
  return { input };
}

/** Organisation connue autour d'une personne (manager, N-1, pairs ; sinon même domaine), port de `nnOrgLines`. */
function orgPerson(c: { id: string; firstName: string; lastName: string; title: string; jobCategory: string; managerId: string | null }, all: typeof c[], cfg: AppConfig): OrgPerson {
  const byId = new Map(all.map((x) => [x.id, x]));
  const who = (x: typeof c) => `${fullName(x)}${x.title ? " (" + x.title + ")" : ""}`;
  const chain: string[] = []; let m = c.managerId ? byId.get(c.managerId) : undefined; let k = 0; const seen = new Set<string>([c.id]);
  while (m && k < 4 && !seen.has(m.id)) { chain.push(who(m)); seen.add(m.id); m = m.managerId ? byId.get(m.managerId) : undefined; k++; }
  const reports = all.filter((x) => x.managerId === c.id && x.id !== c.id).map(who);
  const m0 = c.managerId ? byId.get(c.managerId) : undefined;
  const peers = m0 ? all.filter((x) => x.managerId === m0.id && x.id !== c.id).map(who) : [];
  const sameDomain = !chain.length && !reports.length ? all.filter((x) => x.id !== c.id && x.title && x.jobCategory && x.jobCategory === c.jobCategory).map(who) : [];
  return { who: who(c), categoryLabel: c.jobCategory ? labelOf(cfg.jc, c.jobCategory) : "", chain, reports, peers, sameDomain };
}

/** Entrées du brief « Contexte » d'une note de RDV (utilisé par la création de note Notion à l'étape (e)). */
export async function noteContextInput(accountId: string, contactIds: string[], noteType: string, date: string): Promise<{ input: NoteContextInput; people: string[] } | null> {
  const b = await accountBase(accountId); if (!b) return null;
  const { a, cfg } = b;
  const [pages, notes] = await Promise.all([readNotionPages(b.pages, NOTE_CONTEXT_LIMITS.pages, NOTE_CONTEXT_LIMITS.charsPerPage), readNotionPages(b.noteUrls, NOTE_CONTEXT_LIMITS.notes, NOTE_CONTEXT_LIMITS.charsPerNote)]);
  const ppl = contactIds.map((id) => a.contacts.find((c) => c.id === id)).filter((c): c is NonNullable<typeof c> => Boolean(c));
  const f = accountFields(a, cfg);
  const input: NoteContextInput = { noteType, date, account: { name: f.name, country: f.country, industry: f.industry, employees: f.employees, statusLabel: f.statusLabel, crm: f.crm, reps: f.reps, nba: f.nba, vr: f.vr, rfp: f.rfp, notes: f.notes }, interactions: a.interactions.map(ixLine), pages, notes, people: ppl.map((c) => orgPerson(c, a.contacts, cfg)) };
  return { input, people: ppl.map(fullName) };
}
