import Link from "next/link";
import { notFound } from "next/navigation";
import { contactDetail, accountColleagues } from "@/lib/queries/contacts";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db";
import { Badge, Star } from "@/components/Badge";
import ContactHistory from "@/components/ContactHistory";
import ContactForm from "@/components/ContactForm";
import EditToggle from "@/components/EditToggle";
import AiSummary from "@/components/AiSummary";
import { aiEnabled } from "@/lib/ai";
import { summaryRecord, newSince } from "@/lib/ai/summary";
import ContactFlags from "@/components/ContactFlags";
import DangerButton from "@/components/DangerButton";
import CallListButton from "@/components/CallListButton";
import { getMe } from "@/lib/me";
import KeyPeopleStar from "./KeyPeopleStar";
import { deleteContact } from "@/app/actions/contacts";
import { fmtDate, relDate, ownerName } from "@/lib/format";

export default async function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [c, cfg, me] = await Promise.all([contactDetail(id), getConfig(), getMe()]);
  if (!c) notFound();
  const [colleagues, accounts] = await Promise.all([accountColleagues(c.accountId), getDb().account.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } })]);
  const typeColors = ((cfg.constants.statusColors as { interactions?: Record<string, string> } | undefined)?.interactions) ?? {};
  const types = (cfg.constants.interactionTypes as string[] | undefined) ?? ["Voice note", "LinkedIn", "Email", "Call", "RDV", "Événement", "Relance", "Note"];
  const d = (x: Date | null) => (x ? x.toISOString().slice(0, 10) : "");
  const history = c.interactions.map((ix) => ({ id: ix.id, version: ix.version, date: d(ix.date), type: ix.type, text: ix.text, title: ix.title, body: ix.body, brief: ix.brief, notionUrl: ix.notionUrl, authorCode: ix.authorCode, callOutcome: ix.callOutcome, secondMeetingDate: ix.secondMeetingDate ? d(ix.secondMeetingDate) : null, approved: ix.approved, source: ix.source, participants: ix.participants.map((p) => ({ id: p.contactId, name: `${p.contact.firstName} ${p.contact.lastName}`.trim(), isPrimary: p.isPrimary })) }));
  const events = c.contactEvents.map((e) => ({ eventId: e.eventId, label: e.event.label, met: e.met as { at?: number; by?: string; nt?: string; oc?: string; ix?: string } | null }));
  const formValues = { id: c.id, version: c.version, accountId: c.accountId, firstName: c.firstName, lastName: c.lastName, title: c.title, email: c.email, phone: c.phone, phone2: c.phone2, linkedinUrl: c.linkedinUrl, status: c.status, approachChannel: c.approachChannel, approachedBy: c.approachedBy, jobCategory: c.jobCategory, isKeyPeople: c.isKeyPeople, campaign: c.campaign, country: c.country, city: c.city, cityCountry: c.cityCountry, managerId: c.managerId ?? "", notes: c.notes, events: c.contactEvents.map((e) => e.eventId) };
  const myCalls = c.callListEntries;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-500"><Link className="link" href="/contacts">Contacts</Link> › <Link className="link" href={`/comptes/${c.accountId}`}>{c.account.name}</Link></div>
      <EditToggle
        form={<ContactForm cfg={cfg} initial={formValues} accounts={accounts} colleagues={colleagues} />}
        view={
          <section className="card">
            <div className="flex flex-wrap items-start gap-4">
              <div className="min-w-0 flex-1">
                <h1 className="flex items-center gap-2 text-2xl font-semibold"><KeyPeopleStar id={c.id} on={c.isKeyPeople} /> {c.firstName} {c.lastName}</h1>
                <div className="text-zinc-600">{c.title}{c.title && " · "}<Link className="link" href={`/comptes/${c.accountId}`}>{c.account.name}</Link>{c.country && ` · ${c.country}`}{c.city && ` · ${c.city}`}</div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Badge value={c.status} list={cfg.ct} /><Badge value={c.jobCategory} list={cfg.jc} /><Badge value={c.approachChannel} list={cfg.ap} />
                  {c.approachedBy && <span className="text-xs text-zinc-500">approché par {ownerName(c.approachedBy)}</span>}
                  {c.campaign && <span className="rounded bg-zinc-100 px-1.5 text-xs">{c.campaign}</span>}
                  {c.contactEvents.map((e) => <span key={e.eventId} className="rounded bg-orange-50 px-1.5 text-xs text-orange-800">{e.event.label}</span>)}
                </div>
                <div className="mt-3 grid gap-3 md:grid-cols-3">
                  <ContactFlags id={c.id} phone={c.phone} phone2={c.phone2} email={c.email} badPhones={c.badPhones} badEmails={c.badEmails} />
                  <div className="text-sm">
                    <div className="mb-1"><CallListButton contactId={c.id} on={c.callListEntries.some((e) => e.ownerCode === me)} bad={c.badPhones.includes(c.phone)} label /></div>
                    {c.linkedinUrl && <div><a className="link" href={c.linkedinUrl} target="_blank" rel="noreferrer">LinkedIn ↗</a></div>}
                    {c.manager && <div>Manager : <Link className="link" href={`/contacts/${c.manager.id}`}>{c.manager.firstName} {c.manager.lastName}</Link></div>}
                    {c.reports.length > 0 && <div>N-1 : {c.reports.map((r, k) => <span key={r.id}>{k > 0 && ", "}<Link className="link" href={`/contacts/${r.id}`}>{r.firstName} {r.lastName}</Link></span>)}</div>}
                    {myCalls.map((e) => <div key={e.id} className="text-zinc-600">Cold call {ownerName(e.ownerCode)}{e.callbackDate ? ` · rappel le ${fmtDate(e.callbackDate)}` : ""}{e.note ? ` · ${e.note}` : ""}</div>)}
                  </div>
                  <div className="text-sm">
                    <div>Dernier contact : {c.last.date ? <b title={fmtDate(c.last.date)}>{relDate(c.last.date)}</b> : <span className="text-zinc-400">jamais</span>} {c.last.source && <span className="text-xs text-zinc-400">{c.last.source}</span>}</div>
                    <div>Interactions : <b>{c.interactions.length + c.gmail.length + c.notionNotes.length}</b> <span className="text-xs text-zinc-400">(CRM {c.interactions.length} · Gmail {c.gmail.length} · Notion {c.notionNotes.length})</span></div>
                  </div>
                </div>
                {c.notes && <div className="mt-3 whitespace-pre-wrap rounded bg-zinc-50 p-2 text-sm text-zinc-700">{c.notes}</div>}
              </div>
            </div>
          </section>
        }
      />
      <AiSummary kind="contact_summary" entityId={c.id} title="Résumé IA" record={summaryRecord(c.aiSummary)} newSince={newSince(c.aiSummary, c.interactions)} enabled={aiEnabled()} hint="Synthèse en quelques puces de l'historique, des rencontres et des notes Notion de ce contact." />
      <ContactHistory contactId={c.id} accountName={c.account.name} interactions={history} notes={c.notionNotes} mails={c.gmail} events={events} colleagues={colleagues} types={types} typeColors={typeColors} />
      <div className="flex justify-end"><DangerButton label="Supprimer ce contact" confirmText={`Supprimer ${c.firstName} ${c.lastName} ? (suppression logique, annulable dans Admin)`} action={deleteContact.bind(null, c.id)} /></div>
    </div>
  );
}
