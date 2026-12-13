"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { fmtDate, ownerName } from "@/lib/format";
import { deleteInteraction } from "@/app/actions/interactions";
import InteractionForm, { type Colleague, type IxValues } from "./InteractionForm";
import NoteItem, { isNote } from "./NoteItem";

export type HistoryIx = { id: string; version: number; date: string; type: string; text: string; title: string; body: string; brief: string; notionUrl: string; authorCode: string; callOutcome: string | null; secondMeetingDate: string | null; approved: boolean; source: string; participants: { id: string; name: string; isPrimary: boolean }[] };
export type HistoryNote = { pageKey: string; date: string; title: string; url: string };
export type HistoryMail = { key: string; date: string; dir: string; by: string; n: number };
export type HistoryEvent = { eventId: string; label: string; met: { at?: number; by?: string; nt?: string; oc?: string; ix?: string } | null };

const OUTCOME_LABEL: Record<string, string> = { rdv: "RDV fixé", disc: "Discussion", int: "Intéressé", nr: "Pas de réponse", cb: "Rappeler", no: "Pas intéressé", bad: "Mauvais numéro" };
const EV_OUTCOME: Record<string, string> = { rdv: "RDV pris", int: "Intéressé", chat: "Simple échange", no: "Pas intéressé" };
type Filter = "all" | "gmail" | "notion" | "event";
/** Ouvre le bandeau contact en mode note (nouvelle note ou modification). */
const openNote = (id: string, note: string) => window.dispatchEvent(new CustomEvent("sb:open-contact", { detail: { id, note } }));

/** Historique d'un contact : interactions CRM, fils Gmail, notes Notion, rencontres en évènement. */
export default function ContactHistory({ contactId, accountName, interactions, notes, mails, events, colleagues, types, typeColors }: { contactId: string; accountName: string; interactions: HistoryIx[]; notes: HistoryNote[]; mails: HistoryMail[]; events: HistoryEvent[]; colleagues: Colleague[]; types: string[]; typeColors: Record<string, string> }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [, start] = useTransition();
  type Item = { kind: "ix"; date: string; ix: HistoryIx } | { kind: "note"; date: string; note: HistoryNote } | { kind: "mail"; date: string; mail: HistoryMail } | { kind: "event"; date: string; ev: HistoryEvent };
  // Une rencontre salon (contact_events.met) et l'interaction « Événement » créée au même moment
  // (crm.html stockait le lien dans met.ix, sinon même date et texte commençant par le nom du salon)
  // sont une seule et même chose : on n'affiche qu'une ligne, celle de l'interaction (modifiable).
  const metDate = (ev: HistoryEvent) => (ev.met?.at ? new Date(ev.met.at).toISOString().slice(0, 10) : "");
  const eventOfIx = new Map<string, HistoryEvent>();
  for (const ev of events) {
    if (!ev.met) continue;
    const ix = interactions.find((i) => i.id === ev.met?.ix) ?? interactions.find((i) => i.type === "Événement" && i.date === metDate(ev) && i.text.toLowerCase().startsWith(ev.label.toLowerCase()));
    if (ix) eventOfIx.set(ix.id, ev);
  }
  const merged = new Set(eventOfIx.values());
  const standaloneEvents = events.filter((e) => e.met && !merged.has(e));
  const items: Item[] = [
    ...interactions.map((ix) => ({ kind: "ix" as const, date: ix.date, ix })),
    ...notes.map((note) => ({ kind: "note" as const, date: note.date, note })),
    ...mails.map((mail) => ({ kind: "mail" as const, date: mail.date, mail })),
    ...standaloneEvents.map((ev) => ({ kind: "event" as const, date: metDate(ev), ev })),
  ].filter((it) => filter === "all" ? true : filter === "gmail" ? it.kind === "mail" : filter === "notion" ? it.kind === "note" || (it.kind === "ix" && (!!it.ix.notionUrl || isNote(it.ix))) : it.kind === "event" || (it.kind === "ix" && it.ix.type === "Événement"))
   .sort((a, b) => b.date.localeCompare(a.date));
  const counts = { all: interactions.length + notes.length + mails.length + standaloneEvents.length, gmail: mails.length, notion: notes.length + interactions.filter((i) => i.notionUrl || isNote(i)).length, event: standaloneEvents.length + interactions.filter((i) => i.type === "Événement").length };
  const toValues = (ix: HistoryIx): IxValues => ({ id: ix.id, version: ix.version, date: ix.date, type: ix.type, text: ix.text, notionUrl: ix.notionUrl, callOutcome: ix.callOutcome ?? "", secondMeetingDate: ix.secondMeetingDate ?? "", approved: ix.approved, participantIds: ix.participants.map((p) => p.id) });
  return (
    <section className="card" id="nouvelle">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">Historique <span className="text-sm font-normal text-zinc-500">{counts.all}</span></h2>
        {(["all", "gmail", "notion", "event"] as Filter[]).map((f) => <button key={f} type="button" className={`chip ${filter === f ? "on" : ""}`} onClick={() => setFilter(f)}>{{ all: "Tout", gmail: "Gmail", notion: "Notes", event: "Event" }[f]} <span className="opacity-60">{counts[f]}</span></button>)}
        <span className="flex-1" />
        {!adding && <button type="button" className="btn" onClick={() => setAdding(true)}>+ Interaction</button>}
        <button type="button" className="btn-primary" onClick={() => openNote(contactId, "new")}>+ Note de RDV</button>
      </div>
      {adding && <div className="mb-3"><InteractionForm contactId={contactId} colleagues={colleagues} types={types} onDone={() => setAdding(false)} /></div>}
      <ul className="divide-y divide-zinc-100">
        {items.map((it) => {
          if (it.kind === "ix") {
            const ix = it.ix;
            if (isNote(ix)) return <li key={ix.id} className="tl-one py-2"><NoteItem ix={ix} contactId={contactId} accountName={accountName} onEdit={() => openNote(contactId, ix.id)} onChange={() => {}} onDelete={() => { if (confirm("Supprimer cette note ?")) start(() => { deleteInteraction(ix.id); }); }} /></li>;
            if (editing === ix.id) return <li key={ix.id} className="py-2"><InteractionForm contactId={contactId} colleagues={colleagues} types={types} initial={toValues(ix)} onDone={() => setEditing(null)} /></li>;
            const others = ix.participants.filter((p) => p.id !== contactId);
            return (
              <li key={ix.id} className="group flex gap-3 py-2 text-sm">
                <div className="w-20 shrink-0 text-zinc-500">{fmtDate(ix.date)}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded px-1.5 py-0.5 text-xs font-medium text-white" style={{ background: typeColors[ix.type] ?? "#C3CCD8" }}>{ix.type}</span>
                    {eventOfIx.get(ix.id) && <span className="rounded bg-orange-50 px-1.5 text-xs text-orange-800">{eventOfIx.get(ix.id)!.label}{eventOfIx.get(ix.id)!.met?.oc && ` · ${EV_OUTCOME[eventOfIx.get(ix.id)!.met!.oc!] ?? eventOfIx.get(ix.id)!.met!.oc}`}</span>}
                    {ix.callOutcome && <span className="rounded bg-zinc-100 px-1.5 text-xs">{OUTCOME_LABEL[ix.callOutcome] ?? ix.callOutcome}</span>}
                    {ix.secondMeetingDate && <span className="rounded bg-emerald-50 px-1.5 text-xs text-emerald-700">RDV en 2 temps · {fmtDate(ix.secondMeetingDate)}</span>}
                    {ix.source === "granola" && <span className="rounded bg-violet-50 px-1.5 text-xs text-violet-700">Granola</span>}
                    {ix.notionUrl && <a className="link text-xs" href={ix.notionUrl} target="_blank" rel="noreferrer">note Notion ↗</a>}
                    {others.length > 0 && <span className="text-xs text-zinc-500">avec {others.map((p, k) => <span key={p.id}>{k > 0 && ", "}<Link className="link" href={`/contacts/${p.id}`}>{p.name}</Link></span>)}</span>}
                    <span className="ml-auto text-xs text-zinc-400">{ownerName(ix.authorCode)}{ix.approved ? " · approuvé" : ""}</span>
                  </div>
                  {ix.text && <div className="mt-0.5 whitespace-pre-wrap text-zinc-700">{ix.text}</div>}
                </div>
                <div className="flex shrink-0 gap-1 opacity-0 group-hover:opacity-100">
                  <button type="button" className="btn-sm" onClick={() => setEditing(ix.id)}>Modifier</button>
                  <button type="button" className="btn-sm text-red-600" onClick={() => { if (confirm("Supprimer cette interaction ?")) start(() => { deleteInteraction(ix.id); }); }}>Supprimer</button>
                </div>
              </li>
            );
          }
          if (it.kind === "note") return <li key={it.note.pageKey} className="flex gap-3 py-2 text-sm"><div className="w-20 shrink-0 text-zinc-500">{fmtDate(it.date)}</div><div><span className="rounded bg-zinc-800 px-1.5 py-0.5 text-xs text-white">Note Notion</span> {it.note.url ? <a className="link ml-1" href={it.note.url} target="_blank" rel="noreferrer">{it.note.title} ↗</a> : <span className="ml-1">{it.note.title}</span>}</div></li>;
          if (it.kind === "mail") return <li key={it.mail.key} className="flex gap-3 py-2 text-sm"><div className="w-20 shrink-0 text-zinc-500">{fmtDate(it.date)}</div><div><span className="rounded bg-amber-500 px-1.5 py-0.5 text-xs text-white">Gmail</span> <span className="ml-1 text-zinc-700">{it.mail.dir === "out" ? "Email envoyé" : "Email reçu"} · {it.mail.n} message{it.mail.n > 1 ? "s" : ""}</span><span className="ml-2 text-xs text-zinc-400">{ownerName(it.mail.by)}</span></div></li>;
          return <li key={it.ev.eventId} className="flex gap-3 py-2 text-sm"><div className="w-20 shrink-0 text-zinc-500">{fmtDate(it.date)}</div><div className="min-w-0"><span className="rounded bg-orange-500 px-1.5 py-0.5 text-xs text-white">Événement</span> <span className="ml-1 font-medium">{it.ev.label}</span>{it.ev.met?.oc && <span className="ml-2 rounded bg-zinc-100 px-1.5 text-xs">{EV_OUTCOME[it.ev.met.oc] ?? it.ev.met.oc}</span>}<span className="ml-2 text-xs text-zinc-400">{ownerName(it.ev.met?.by)}</span>{it.ev.met?.nt && <div className="mt-0.5 whitespace-pre-wrap text-zinc-700">{it.ev.met.nt}</div>}</div></li>;
        })}
        {!items.length && <li className="py-3 text-sm text-zinc-500">Aucun élément.</li>}
      </ul>
    </section>
  );
}
