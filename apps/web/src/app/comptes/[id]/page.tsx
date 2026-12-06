import Link from "next/link";
import { notFound } from "next/navigation";
import { accountDetail } from "@/lib/queries/accounts";
import { getConfig } from "@/lib/config";
import { Badge } from "@/components/Badge";
import AccountForm from "@/components/AccountForm";
import EditToggle from "@/components/EditToggle";
import AiSummary from "@/components/AiSummary";
import { aiEnabled } from "@/lib/ai";
import { summaryRecord, newSince } from "@/lib/ai/summary";
import { pendingSuggestions, type SuggestionItem } from "@sbcrm/ai";
import { currentSugValues } from "@/lib/ai/gather";
import Suggestions from "@/components/Suggestions";
import DangerButton from "@/components/DangerButton";
import CallListButton from "@/components/CallListButton";
import { getMe } from "@/lib/me";
import { deleteAccount } from "@/app/actions/accounts";
import { fmtDate, relDate, ownerName } from "@/lib/format";
import { gmailThreadCount } from "@sbcrm/core";

export default async function AccountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [a, cfg, me] = await Promise.all([accountDetail(id), getConfig(), getMe()]);
  if (!a) notFound();
  const typeColors = ((cfg.constants.statusColors as { interactions?: Record<string, string> } | undefined)?.interactions) ?? {};
  const sugRaw = a.suggestions as { t?: number; by?: string; items?: SuggestionItem[] } | null;
  const sugCurrent = currentSugValues(a);
  const sug = pendingSuggestions(sugRaw?.items ?? [], sugCurrent, a.suggestionsDismissed);
  const ai = aiEnabled();
  const pages = a.notionPages as { title: string; url: string }[];
  const Field = ({ l, v }: { l: string; v: React.ReactNode }) => <div><div className="text-xs text-zinc-500">{l}</div><div className="text-sm">{v || <span className="text-zinc-400">—</span>}</div></div>;
  return (
    <div className="flex flex-col gap-4">
      <div className="text-sm text-zinc-500"><Link className="link" href="/comptes">Comptes</Link> › {a.name}</div>
      <EditToggle
        form={<AccountForm cfg={cfg} initial={{ id: a.id, version: a.version, name: a.name, region: a.region, country: a.country, ownerCode: a.ownerCode, isTarget: a.isTarget, isQualified: a.isQualified, employees: a.employees, fieldReps: a.fieldReps, segment: a.segment, status: a.status, industry: a.industry, crmInPlace: a.crmInPlace, nbaTool: a.nbaTool, rfpTool: a.rfpTool, voiceReporting: a.voiceReporting, marketingTool: a.marketingTool, notes: a.notes }} />}
        view={
          <section className="card">
            <h1 className="text-2xl font-semibold">{a.isTarget && <span className="mr-1 text-amber-500" title="Cible prioritaire">◆</span>}{a.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-zinc-600">
              <Badge value={a.status} list={cfg.acc} />
              {a.industry && <span>{a.industry}</span>}{a.country && <span>· {a.country}</span>}{a.region && <span>· {a.region}</span>}
              <span>· {ownerName(a.ownerCode) || "sans propriétaire"}</span>
              {a.isQualified && <span className="rounded bg-emerald-50 px-1.5 text-xs text-emerald-700">démo / qualifié</span>}
              {a.isStub && <span className="rounded bg-zinc-100 px-1.5 text-xs">créé automatiquement</span>}
              <span className="ml-auto">Dernier contact : {a.last.date ? <b title={fmtDate(a.last.date)}>{relDate(a.last.date)}</b> : <span className="text-zinc-400">jamais</span>} <span className="text-xs text-zinc-400">{a.last.source}</span></span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-8">
              <Field l="Employés" v={a.employees?.toLocaleString("fr-FR")} /><Field l="Commerciaux terrain" v={a.fieldReps?.toLocaleString("fr-FR")} /><Field l="Segment" v={a.segment} />
              <Field l="CRM en place" v={a.crmInPlace} /><Field l="NBA" v={a.nbaTool} /><Field l="Outil RFP" v={a.rfpTool} /><Field l="Voice reporting" v={a.voiceReporting} /><Field l="Outil marketing" v={a.marketingTool} />
            </div>
            <div className="mt-3"><Suggestions accountId={a.id} items={sug} current={sugCurrent} last={sugRaw?.t ? { t: sugRaw.t, by: sugRaw.by ?? "" } : null} enabled={ai} /></div>
            {a.notes && <div className="mt-3 whitespace-pre-wrap rounded bg-zinc-50 p-2 text-sm text-zinc-700">{a.notes}</div>}
          </section>
        }
      />
      <AiSummary kind="account_summary" entityId={a.id} title="Résumé IA du compte" record={summaryRecord(a.summary)} newSince={newSince(a.summary, a.interactions)} enabled={ai} hint="Synthèse en quelques puces de l'historique, des rencontres et des notes Notion du compte." />
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <section className="card">
          <div className="mb-2 flex items-center gap-2"><h2 className="font-semibold">Contacts <span className="text-sm font-normal text-zinc-500">{a.contacts.length}</span></h2><span className="flex-1" /><Link href={`/contacts/nouveau?compte=${a.id}`} className="btn-sm">+ Contact</Link></div>
          <ul className="divide-y divide-zinc-100">
            {a.contacts.map((c) => (
              <li key={c.id} className="flex items-center gap-2 py-1.5 text-sm">
                <span className={c.isKeyPeople ? "text-amber-500" : "text-zinc-200"} title={c.isKeyPeople ? "Key people" : ""}>★</span>
                <div className="min-w-0 flex-1"><Link className="font-medium hover:underline" href={`/contacts/${c.id}`}>{c.firstName} {c.lastName}</Link><span className="ml-2 text-zinc-500">{c.title}</span></div>
                <Badge value={c.jobCategory} list={cfg.jc} /><Badge value={c.status} list={cfg.ct} />
                <span className="w-14 text-right text-xs text-zinc-400" title="emails Gmail">{gmailThreadCount(c.gmailMeta) || ""}</span>
                <CallListButton contactId={c.id} on={c.callListEntries.some((e) => e.ownerCode === me)} bad={c.badPhones.includes(c.phone)} />
                <Link className="btn-sm" href={`/contacts/${c.id}#nouvelle`} title="Interactions">{a.interactions.filter((i) => i.participants.some((p) => p.contactId === c.id)).length || "+"}</Link>
              </li>
            ))}
            {!a.contacts.length && <li className="py-2 text-sm text-zinc-500">Aucun contact.</li>}
          </ul>
        </section>
        <div className="flex flex-col gap-4">
          <section className="card">
            <h2 className="mb-2 font-semibold">Notion</h2>
            {pages.length ? <ul className="mb-2 text-sm">{pages.map((p) => <li key={p.url}><a className="link" href={p.url} target="_blank" rel="noreferrer">📄 {p.title || p.url} ↗</a></li>)}</ul> : <p className="mb-2 text-sm text-zinc-500">{a.notionNone ? "Aucune page Notion (confirmé)." : "Aucune page Notion liée."}</p>}
            {a.notionNotes.length > 0 && (
              <>
                <div className="mb-1 text-xs font-medium text-zinc-500">Notes de réunion ({a.notionNotes.length})</div>
                <ul className="max-h-72 divide-y divide-zinc-100 overflow-auto text-sm">
                  {a.notionNotes.map((n) => <li key={n.pageKey || n.url} className="flex gap-2 py-1"><span className="w-20 shrink-0 text-zinc-500">{fmtDate(n.date)}</span><div className="min-w-0"><a className="link" href={n.url} target="_blank" rel="noreferrer">{n.title || "(sans titre)"}</a>{n.contacts.length > 0 && <div className="truncate text-xs text-zinc-500">{n.contacts.map((c) => c.name).join(", ")}</div>}</div></li>)}
                </ul>
              </>
            )}
          </section>
          {a.eventTracking.length > 0 && (
            <section className="card">
              <h2 className="mb-2 font-semibold">Suivi par évènement</h2>
              <ul className="text-sm">{a.eventTracking.map((t) => { const d = t.data as { by?: string; at?: number }; return <li key={t.eventId} className="flex gap-2 py-0.5"><span className="flex-1">{t.event.label}</span><span className="text-zinc-500">{ownerName(t.who || d.by || a.ownerCode)}{d.at ? ` · ${fmtDate(new Date(d.at))}` : ""}{t.addedManually ? " · ajouté" : ""}</span></li>; })}</ul>
            </section>
          )}
          <div id="brief"><AiSummary kind="event_brief" entityId={a.id} title="Brief salon" record={summaryRecord(a.eventBrief)} newSince={newSince(a.eventBrief, a.interactions)} enabled={ai} hint="Brief express à lire sur le stand : CRM, suggestions / NBA, voice assistant, sales team, où on en est avec nous." /></div>
        </div>
      </div>
      <section className="card">
        <h2 className="mb-2 font-semibold">Interactions <span className="text-sm font-normal text-zinc-500">{a.interactions.length}{a.interactions.length === 200 ? " dernières" : ""}</span></h2>
        <ul className="divide-y divide-zinc-100">
          {a.interactions.map((ix) => (
            <li key={ix.id} className="flex gap-3 py-1.5 text-sm">
              <span className="w-20 shrink-0 text-zinc-500">{fmtDate(ix.date)}</span>
              <span className="shrink-0 rounded px-1.5 py-0.5 text-xs font-medium text-white" style={{ background: typeColors[ix.type] ?? "#C3CCD8" }}>{ix.type}</span>
              <span className="shrink-0">{ix.participants.map((p, k) => <span key={p.contactId}>{k > 0 && ", "}<Link className="link" href={`/contacts/${p.contactId}`}>{p.contact.firstName} {p.contact.lastName}</Link></span>)}</span>
              <span className="min-w-0 flex-1 truncate text-zinc-600" title={ix.text}>{ix.text}</span>
              {ix.notionUrl && <a className="link shrink-0 text-xs" href={ix.notionUrl} target="_blank" rel="noreferrer">Notion ↗</a>}
              <span className="shrink-0 text-xs text-zinc-400">{ownerName(ix.authorCode)}</span>
            </li>
          ))}
          {!a.interactions.length && <li className="py-2 text-sm text-zinc-500">Aucune interaction.</li>}
        </ul>
      </section>
      <div className="flex justify-end"><DangerButton label="Supprimer ce compte" confirmText={`Supprimer ${a.name} ? (suppression logique)`} action={deleteAccount.bind(null, a.id)} /></div>
    </div>
  );
}
