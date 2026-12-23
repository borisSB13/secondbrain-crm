import Link from "next/link";
import { notFound } from "next/navigation";
import { accountDetail, accountFieldValues } from "@/lib/queries/accounts";
import { getConfig } from "@/lib/config";
import AccountHeader from "@/components/AccountHeader";
import AccountBody from "@/components/AccountBody";
import AiSummary from "@/components/AiSummary";
import { aiEnabled } from "@/lib/ai";
import { summaryRecord, newSince } from "@/lib/ai/summary";
import { pendingSuggestions, type SuggestionItem } from "@sbcrm/ai";
import { currentSugValues } from "@/lib/ai/gather";
import Suggestions from "@/components/Suggestions";
import DangerButton from "@/components/DangerButton";
import { getMe } from "@/lib/me";
import { deleteAccount } from "@/app/actions/accounts";
import { fmtDate, ownerName } from "@/lib/format";
import { after } from "next/server";
import NotionRefresh from "@/components/NotionRefresh";
import { notionInventory } from "@/lib/notion/notes";

export default async function AccountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [a, cfg, me, values] = await Promise.all([accountDetail(id), getConfig(), getMe(), accountFieldValues()]);
  // Notes Notion : la page affiche le cache ; s'il est périmé (24 h) ou ancien (sans la liste des bases), Notion est relu après la réponse.
  if (a) after(() => notionInventory(a.id).catch(() => {}));
  if (!a) notFound();
  const sugRaw = a.suggestions as { t?: number; by?: string; items?: SuggestionItem[] } | null;
  const sugCurrent = currentSugValues(a);
  const sug = pendingSuggestions(sugRaw?.items ?? [], sugCurrent, a.suggestionsDismissed);
  const ai = aiEnabled();
  const pages = a.notionPages as { title: string; url: string }[];
  const types = (cfg.constants.interactionTypes as string[] | undefined) ?? ["Voice note", "LinkedIn", "Email", "Call", "RDV", "Événement", "Relance", "Note"];
  const nRdv = a.contacts.filter((c) => c.status === "RDV confirmé").length;
  const notesByContact = new Map<string, number>();
  for (const n of a.notionNotes) for (const c of n.contacts) notesByContact.set(c.id, (notesByContact.get(c.id) ?? 0) + 1);
  const contacts = a.contacts.map((c) => ({
    id: c.id, name: `${c.firstName} ${c.lastName}`.trim(), title: c.title, jobCategory: c.jobCategory, status: c.status, isKeyPeople: c.isKeyPeople, phone: c.phone, badPhone: c.badPhones.includes(c.phone),
    onCallList: c.callListEntries.some((e) => e.ownerCode === me), managerId: c.managerId, nIx: a.contactStats[c.id]?.n ?? 0, last: a.contactStats[c.id]?.last ?? "", nNotes: notesByContact.get(c.id) ?? 0,
  }));
  const interactions = a.interactions.map((ix) => ({
    id: ix.id, version: ix.version, date: ix.date.toISOString().slice(0, 10), type: ix.type, text: ix.text, title: ix.title, body: ix.body, brief: ix.brief, notionUrl: ix.notionUrl, authorCode: ix.authorCode, callOutcome: ix.callOutcome,
    secondMeetingDate: ix.secondMeetingDate ? ix.secondMeetingDate.toISOString().slice(0, 10) : null, approved: ix.approved, source: ix.source,
    participants: ix.participants.map((p) => ({ id: p.contactId, name: `${p.contact.firstName} ${p.contact.lastName}`.trim(), title: a.contacts.find((c) => c.id === p.contactId)?.title ?? "", isPrimary: p.isPrimary })),
  }));
  const notionToolbar = <span className="flex items-center gap-1.5">
    {pages.map((p) => <a key={p.url} className="btn-sm" href={p.url} target="_blank" rel="noreferrer" title={p.title || p.url}><span className="inline-flex h-[14px] w-[14px] items-center justify-center rounded-[3px] border border-current text-[9px] font-bold">N</span> Fiche Notion</a>)}
    {!pages.length && <span className="muted text-xs">{a.notionNone ? "Aucune fiche Notion (confirmé)" : "Aucune fiche Notion liée"}</span>}
    <NotionRefresh accountId={a.id} />
  </span>;
  return (
    <div className="flex flex-col gap-4">
      <div className="crumb"><Link href="/comptes">Comptes</Link> / {a.name}</div>
      <AccountHeader cfg={{ acc: cfg.acc, users: cfg.users }} values={values}
        a={{ id: a.id, name: a.name, region: a.region, country: a.country, ownerCode: a.ownerCode, isTarget: a.isTarget, isQualified: a.isQualified, isStub: a.isStub, employees: a.employees, fieldReps: a.fieldReps, segment: a.segment, status: a.status, industry: a.industry, crmInPlace: a.crmInPlace, nbaTool: a.nbaTool, rfpTool: a.rfpTool, voiceReporting: a.voiceReporting, marketingTool: a.marketingTool, notes: a.notes, nContacts: a.contacts.length, nRdv, last: a.last }}>
        <Suggestions accountId={a.id} items={sug} current={sugCurrent} last={sugRaw?.t ? { t: sugRaw.t, by: sugRaw.by ?? "" } : null} enabled={ai} />
      </AccountHeader>
      <AiSummary kind="account_summary" entityId={a.id} title="Résumé IA du compte" record={summaryRecord(a.summary)} newSince={newSince(a.summary, a.interactions)} enabled={ai} hint="Synthèse en quelques puces de l'historique, des rencontres et des notes Notion du compte." />
      <AccountBody accountId={a.id} accountName={a.name} contacts={contacts} interactions={interactions} notes={a.notionNotes} cfg={{ ct: cfg.ct, jc: cfg.jc, ap: cfg.ap, events: cfg.events, users: cfg.users }} me={me} types={types} notionToolbar={notionToolbar}
        aside={<>
          {a.eventTracking.length > 0 && (
            <section className="card">
              <h2 className="mb-2 font-semibold">Suivi par évènement</h2>
              <ul className="text-sm">{a.eventTracking.map((t) => { const d = t.data as { by?: string; at?: number }; return <li key={t.eventId} className="flex gap-2 py-0.5"><span className="flex-1">{t.event.label}</span><span className="muted">{ownerName(t.who || d.by || a.ownerCode)}{d.at ? ` · ${fmtDate(new Date(d.at))}` : ""}{t.addedManually ? " · ajouté" : ""}</span></li>; })}</ul>
            </section>
          )}
          <div id="brief"><AiSummary kind="event_brief" entityId={a.id} title="Brief salon" record={summaryRecord(a.eventBrief)} newSince={newSince(a.eventBrief, a.interactions)} enabled={ai} hint="Brief express à lire sur le stand : CRM, suggestions / NBA, voice assistant, sales team, où on en est avec nous." /></div>
        </>} />
      <div className="flex justify-end"><DangerButton label="Supprimer le compte" confirmText={`Supprimer ${a.name} ? (suppression logique)`} action={deleteAccount.bind(null, a.id)} /></div>
    </div>
  );
}
