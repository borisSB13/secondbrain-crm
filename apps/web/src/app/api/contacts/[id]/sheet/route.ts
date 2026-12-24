import { contactDetail, accountColleagues } from "@/lib/queries/contacts";
import { getConfig } from "@/lib/config";
import { apiUser, unauthorized } from "@/lib/me";
import { aiEnabled } from "@/lib/ai";
import { summaryRecord, newSince } from "@/lib/ai/summary";
import { noteDrafts } from "@/app/actions/notes";
import { feEnabled } from "@/lib/fullenrich";
import { after } from "next/server";
import { notionInventory } from "@/lib/notion/notes";
import { contactOutreach } from "@/lib/outreach/queries";

export const dynamic = "force-dynamic";

/** Fiche contact complète pour le bandeau latéral (JSON sérialisable). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await apiUser(); if (!me) return unauthorized();
  const [c, cfg] = await Promise.all([contactDetail(id), getConfig()]);
  if (!c) return Response.json({ error: "Contact introuvable" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  const [colleagues, drafts, outreach] = await Promise.all([accountColleagues(c.accountId), noteDrafts(id), contactOutreach(id)]);
  after(() => notionInventory(c.accountId).catch(() => {})); // notes Notion du compte relues si le cache est périmé
  const d = (x: Date | null) => (x ? x.toISOString().slice(0, 10) : "");
  const typeColors = ((cfg.constants.statusColors as { interactions?: Record<string, string> } | undefined)?.interactions) ?? {};
  const types = (cfg.constants.interactionTypes as string[] | undefined) ?? ["Voice note", "LinkedIn", "Email", "Call", "RDV", "Événement", "Relance", "Note"];
  const sheet = {
    contact: {
      id: c.id, version: c.version, accountId: c.accountId, accountName: c.account.name, firstName: c.firstName, lastName: c.lastName, title: c.title, email: c.email, phone: c.phone, phone2: c.phone2,
      linkedinUrl: c.linkedinUrl, status: c.status, approachChannel: c.approachChannel, approachedBy: c.approachedBy, jobCategory: c.jobCategory, isKeyPeople: c.isKeyPeople, campaign: c.campaign,
      country: c.country, city: c.city, managerId: c.managerId ?? "", notes: c.notes, badPhones: c.badPhones, badEmails: c.badEmails, events: c.contactEvents.map((e) => e.eventId),
      reports: c.reports.map((r) => ({ id: r.id, name: `${r.firstName} ${r.lastName}`.trim(), title: r.title })),
      inCallList: c.callListEntries.some((e) => e.ownerCode === me), lastDate: c.last.date, lastSource: c.last.source, enrich: c.enrichMeta ?? {}, doNotContact: c.doNotContact,
    },
    outreach,
    interactions: c.interactions.map((ix) => ({ id: ix.id, version: ix.version, date: d(ix.date), type: ix.type, text: ix.text, title: ix.title, body: ix.body, brief: ix.brief, notionUrl: ix.notionUrl, authorCode: ix.authorCode, callOutcome: ix.callOutcome, secondMeetingDate: ix.secondMeetingDate ? d(ix.secondMeetingDate) : null, approved: ix.approved, source: ix.source, granola: ix.granolaId ? "done" : null, participants: ix.participants.map((p) => ({ id: p.contactId, name: `${p.contact.firstName} ${p.contact.lastName}`.trim(), isPrimary: p.isPrimary })) })),
    notes: c.notionNotes,
    mails: c.gmail.map((g) => ({ key: g.key, threadId: g.threadId, date: g.date, dir: g.dir, by: g.by, n: g.n, subject: g.subject })),
    events: c.contactEvents.map((e) => ({ eventId: e.eventId, label: e.event.label, met: e.met as { at?: number; by?: string; nt?: string; oc?: string; ix?: string } | null })),
    colleagues: colleagues.map((x) => ({ id: x.id, firstName: x.firstName, lastName: x.lastName, title: x.title, managerId: x.managerId })),
    cfg: { ct: cfg.ct, jc: cfg.jc, ap: cfg.ap, events: cfg.events, users: cfg.users, types, typeColors },
    me, drafts,
    ai: { record: summaryRecord(c.aiSummary), newSince: newSince(c.aiSummary, c.interactions), enabled: aiEnabled() },
    fe: { enabled: feEnabled() },
  };
  return Response.json(sheet, { headers: { "Cache-Control": "no-store" } });
}
