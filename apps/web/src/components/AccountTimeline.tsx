"use client";
import CalendarIcon from "@/components/CalendarIcon";
import { notePlain } from "@sbcrm/core";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { fmtDate, ownerName, todayISO } from "@/lib/format";
import { createInteraction, updateInteraction, deleteInteraction } from "@/app/actions/interactions";
import dynamic from "next/dynamic";
const NoteModal = dynamic(() => import("./NoteModal"), { ssr: false });

export type TlIx = { id: string; version: number; date: string; type: string; text: string; title?: string; body?: string; brief?: string; notionUrl: string; authorCode: string; callOutcome: string | null; secondMeetingDate: string | null; approved: boolean; source: string; participants: { id: string; name: string; title: string; isPrimary: boolean }[] };
export type TlNote = { pageKey: string; date: string; title: string; url: string; contacts: { id: string; name: string }[]; partner?: string };
export type TlContact = { id: string; name: string };
const IX_NEW = ["Voice note", "LinkedIn", "Email", "Call", "RDV"];
const pageKey = (u: string) => u.replace(/[?#].*$/, "").replace(/-/g, "").slice(-32);

/** Fil du compte (artefact d'origine) : interactions CRM et notes Notion dans une seule liste, du plus récent au plus ancien, avec ajout et édition en ligne. */
export default function AccountTimeline({ accountId, accountName, interactions, notes, contacts, users, me, types, notionToolbar }: { accountId: string; accountName?: string; interactions: TlIx[]; notes: TlNote[]; contacts: TlContact[]; users: { code: string; name: string }[]; me: string; types: string[]; notionToolbar?: React.ReactNode }) {
  const router = useRouter();
  const [filter, setFilter] = useState<"all" | "notion">("all");
  const [editing, setEditing] = useState<string | null>(null);
  const [reading, setReading] = useState<TlIx | null>(null);
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  const have = new Set(interactions.filter((x) => x.notionUrl).map((x) => pageKey(x.notionUrl)));
  const extraNotes = notes.filter((n) => !have.has(pageKey(n.url)));
  const todo = extraNotes.filter((n) => !n.contacts.length && !n.partner).length;
  type Item = { kind: "ix"; date: string; ix: TlIx } | { kind: "note"; date: string; note: TlNote };
  const all: Item[] = [...interactions.map((ix) => ({ kind: "ix" as const, date: ix.date, ix })), ...extraNotes.map((note) => ({ kind: "note" as const, date: note.date, note }))].sort((x, y) => (y.date || "").localeCompare(x.date || ""));
  const nNotion = all.filter((it) => it.kind === "note" || it.ix.notionUrl).length;
  const items = filter === "notion" ? all.filter((it) => it.kind === "note" || it.ix.notionUrl) : all;
  const sorted = [...contacts].sort((x, y) => x.name.localeCompare(y.name, "fr"));
  const remove = (ix: TlIx) => { if (!confirm("Supprimer cette interaction ?")) return; start(async () => { await deleteInteraction(ix.id); router.refresh(); }); };
  return (
    <section className="card">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">Interactions <span className="muted text-sm font-normal">{interactions.length}{extraNotes.length ? ` · ${extraNotes.length} note${extraNotes.length > 1 ? "s" : ""} Notion` : ""}{todo ? ` · ${todo} à rattacher` : ""}</span></h2>
        <span className="flex-1" />{notionToolbar}
      </div>
      {nNotion > 0 && <div className="mb-2.5 flex gap-1.5"><button type="button" className={`chip ${filter === "all" ? "on-navy" : ""}`} onClick={() => setFilter("all")}>Toutes<span className="c">{all.length}</span></button><button type="button" className={`chip ${filter === "notion" ? "on-navy" : ""}`} onClick={() => setFilter("notion")}><NIcon /> Notion<span className="c">{nNotion}</span></button></div>}
      {contacts.length > 0 && filter === "all" && <NewForm accountId={accountId} contacts={sorted} users={users} me={me} onDone={() => router.refresh()} />}
      {err && <p className="mb-2 text-sm text-[var(--red)]">{err}</p>}
      {items.length ? (
        <ul className="tl">
          {items.slice(0, 200).map((it) => {
            if (it.kind === "note") { const n = it.note; return (
              <li key={"n" + n.pageKey}>
                <div className="when"><span>{n.date ? fmtDate(n.date) : "sans date"}</span><span className="pill pill-navy"><NIcon /> Notion</span></div>
                <div><a className="font-medium text-[var(--navy)] hover:underline" href={n.url} target="_blank" rel="noreferrer">{n.title || "(sans titre)"}</a></div>
                <div className="mt-1 flex flex-wrap items-center gap-1">{n.contacts.map((c) => <Link key={c.id} href={`/contacts/${c.id}`} className="pill pill-ok">✓ {c.name}</Link>)}{n.partner && <span className="pill pill-warn">Externe · {n.partner}</span>}{!n.contacts.length && !n.partner && <span className="pill pill-warn">À rattacher</span>}<a className="muted text-xs" href={n.url} target="_blank" rel="noreferrer" title="Ouvrir dans Notion">↗</a></div>
              </li>); }
            const ix = it.ix; const primary = ix.participants.find((p) => p.isPrimary) ?? ix.participants[0]; const others = ix.participants.filter((p) => p !== primary);
            if (editing === ix.id) return <li key={ix.id}><EditForm ix={ix} types={types} users={users} onDone={() => { setEditing(null); router.refresh(); }} onError={setErr} /></li>;
            return (
              <li key={ix.id}>
                <div className="when">
                  <span>{fmtDate(ix.date)}</span>{ix.body || ix.title ? <span className="pill pill-ok">Note de RDV</span> : <span className="pill pill-navy">{ix.type}</span>}{ix.authorCode && <span>{ownerName(ix.authorCode)}</span>}
                  {ix.notionUrl && <a href={ix.notionUrl} target="_blank" rel="noreferrer" title="Note Notion" className="text-[var(--navy)]"><NIcon /></a>}
                  {ix.source === "granola" && <span className="pill pill-navy">Granola</span>}
                  {ix.body || ix.title
                    ? <button type="button" className="x" title="Ouvrir la note" aria-label="Ouvrir la note" onClick={() => { if (primary) window.dispatchEvent(new CustomEvent("sb:open-contact", { detail: { id: primary.id, note: ix.id } })); }}>✎</button>
                    : <button type="button" className="x" title="Modifier" aria-label="Modifier l'interaction" onClick={() => setEditing(ix.id)}>✎</button>}
                  <button type="button" className="x ml-1.5" title="Supprimer" aria-label="Supprimer l'interaction" disabled={pending} onClick={() => remove(ix)}>×</button>
                </div>
                {primary && <div><Link className="who" href={`/contacts/${primary.id}`}>{primary.name}</Link>{others.map((p) => <span key={p.id}>, <Link className="who" href={`/contacts/${p.id}`}>{p.name}</Link></span>)}{primary.title && !others.length && <span className="muted"> · {primary.title}</span>}</div>}
                {ix.body || ix.title
                  ? <button type="button" className="what block w-full text-left" onClick={() => setReading(ix)} aria-haspopup="dialog"><b className="text-[var(--navy)]">{ix.title || ix.text}</b>{ix.body && <div className="noteprev">{notePlain(ix.body, 220)}</div>}<span className="text-[11.5px] text-[var(--green-dark)]">↗ Ouvrir la note</span></button>
                  : ix.text && <div className="what whitespace-pre-wrap">{ix.text}</div>}
                {ix.secondMeetingDate && <div className="mt-1"><span className="pill pill-ok"><CalendarIcon /> RDV obtenu en 2 temps · {fmtDate(ix.secondMeetingDate)}</span></div>}
              </li>
            );
          })}
        </ul>
      ) : <div className="muted py-4 text-center text-sm"><b className="block text-[var(--ink)]">Aucune interaction</b>Les échanges ajoutés apparaîtront ici.</div>}
      {items.length > 200 && <div className="muted mt-2 text-xs">200 plus récentes sur {items.length}</div>}
      {reading && (() => { const primary = reading.participants.find((p) => p.isPrimary) ?? reading.participants[0]; return (
        <NoteModal note={{ id: reading.id, title: reading.title ?? "", date: reading.date, body: reading.body ?? "", brief: reading.brief, authorCode: reading.authorCode, source: reading.source, participants: reading.participants }}
          contactId={primary?.id ?? ""} accountName={accountName ?? ""} onClose={() => setReading(null)} onChange={() => router.refresh()}
          onEdit={primary ? () => { setReading(null); window.dispatchEvent(new CustomEvent("sb:open-contact", { detail: { id: primary.id, note: reading.id } })); } : undefined} />); })()}
    </section>
  );
}

function NIcon() { return <span className="inline-flex h-[14px] w-[14px] items-center justify-center rounded-[3px] border border-current text-[9px] font-bold leading-none" aria-hidden="true">N</span>; }

function NewForm({ accountId, contacts, users, me, onDone }: { accountId: string; contacts: TlContact[]; users: { code: string; name: string }[]; me: string; onDone: () => void }) {
  const [type, setType] = useState("Voice note");
  const [contact, setContact] = useState(contacts[0]?.id ?? "");
  const [date, setDate] = useState(todayISO());
  const [by, setBy] = useState(me);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const submit = () => {
    if (!contact) { setErr("Choisis un contact"); return; }
    const fd = new FormData(); fd.set("contactId", contact); fd.set("date", date); fd.set("type", type); fd.set("text", text); fd.set("authorCode", by);
    start(async () => { const r = await createInteraction(null, fd); if (!r.ok) { setErr(r.error); return; } setErr(""); setText(""); onDone(); });
  };
  return (
    <div className="ixform" data-account={accountId}>
      <div className="flex flex-wrap gap-1.5">{IX_NEW.map((t) => <button key={t} type="button" className={`chip ${type === t ? "on-navy" : ""}`} onClick={() => setType(t)}>{t}</button>)}</div>
      <div className="row2">
        <select className="input" aria-label="Contact" value={contact} onChange={(e) => setContact(e.target.value)}>{contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <input className="input max-w-[150px]" type="date" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value)} />
        <select className="input max-w-[110px]" aria-label="Par" value={by} onChange={(e) => setBy(e.target.value)}>{users.map((u) => <option key={u.code} value={u.code}>{u.name}</option>)}</select>
      </div>
      <textarea className="input" rows={2} placeholder="Note : ce qui a été dit, prochaine étape" aria-label="Note" value={text} onChange={(e) => setText(e.target.value)} />
      {err && <div className="text-xs text-[var(--red)]">{err}</div>}
      <div className="flex justify-end"><button type="button" className="btn-sm btn-primary" disabled={pending} onClick={submit}>Ajouter l'interaction</button></div>
    </div>
  );
}

function EditForm({ ix, types, users, onDone, onError }: { ix: TlIx; types: string[]; users: { code: string; name: string }[]; onDone: () => void; onError: (e: string) => void }) {
  const [date, setDate] = useState(ix.date); const [type, setType] = useState(ix.type); const [by, setBy] = useState(ix.authorCode); const [text, setText] = useState(ix.text);
  const [pending, start] = useTransition();
  const primary = ix.participants.find((p) => p.isPrimary) ?? ix.participants[0];
  const save = () => {
    const fd = new FormData(); fd.set("contactId", primary?.id ?? ""); fd.set("date", date); fd.set("type", type); fd.set("text", text); fd.set("notionUrl", ix.notionUrl); fd.set("callOutcome", ix.callOutcome ?? ""); fd.set("secondMeetingDate", ix.secondMeetingDate ?? ""); if (ix.approved) fd.set("approved", "on"); fd.set("authorCode", by);
    for (const p of ix.participants) if (p !== primary) fd.append("participantIds", p.id);
    start(async () => { const r = await updateInteraction(ix.id, ix.version, null, fd); if (!r.ok) { onError(r.error); return; } onError(""); onDone(); });
  };
  return (
    <div className="ixform m-0">
      <div className="row2">
        <input className="input max-w-[150px]" type="date" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value)} />
        <select className="input" aria-label="Type" value={type} onChange={(e) => setType(e.target.value)}>{[...new Set([...types, ix.type])].map((t) => <option key={t}>{t}</option>)}</select>
        <select className="input" aria-label="Par" value={by} onChange={(e) => setBy(e.target.value)}><option value="">—</option>{users.map((u) => <option key={u.code} value={u.code}>{u.name}</option>)}</select>
      </div>
      <textarea className="input" rows={3} aria-label="Note" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex justify-end gap-2"><button type="button" className="btn-sm" onClick={onDone}>Annuler</button><button type="button" className="btn-sm btn-primary" disabled={pending} onClick={save}>Enregistrer</button></div>
    </div>
  );
}
