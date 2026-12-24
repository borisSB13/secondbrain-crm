"use client";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ValueItem, EventItem } from "@/lib/config";
import type { SummaryRecord } from "@/app/actions/ai";
import { fmtDate, relDate, todayISO, ownerName, initials } from "@/lib/format";
import { setContactField, setManager, toggleKeyPeople, flagBad, toggleContactEvent, deleteContactInline, type SheetField } from "@/app/actions/contacts";
import { createInteraction, deleteInteraction } from "@/app/actions/interactions";
import AiSummary from "./AiSummary";
import CallListButton from "./CallListButton";
import InteractionForm, { type Colleague, type IxValues } from "./InteractionForm";
import type { HistoryIx, HistoryNote, HistoryEvent } from "./history";
import dynamic from "next/dynamic";
import type { NoteInitial } from "./NoteEditor";
import NotionNoteModal from "./NotionNoteModal";
// L'éditeur (Tiptap) n'est chargé qu'à l'ouverture d'une note : il pèse plus que tout le reste du site.
const NoteEditor = dynamic(() => import("./NoteEditor"), { ssr: false, loading: () => <div className="muted p-4 text-sm">Chargement de l’éditeur…</div> });
import NoteItem, { isNote } from "./NoteItem";
import EnrichButton from "./EnrichButton";
import { enrichBlockReason } from "@/lib/enrichRules";
import type { EnrichMeta } from "@/app/actions/enrich";
import type { NoteDraftData } from "@/app/actions/notes";
import type { ProspectMessages } from "@/lib/outreach/queries";
import OutreachBlock from "./OutreachBlock";

type SheetContact = {
  id: string; version: number; accountId: string; accountName: string; firstName: string; lastName: string; title: string; email: string; phone: string; phone2: string; linkedinUrl: string;
  status: string; approachChannel: string; approachedBy: string; jobCategory: string; isKeyPeople: boolean; campaign: string; country: string; city: string; managerId: string; notes: string;
  badPhones: string[]; badEmails: string[]; events: string[]; reports: { id: string; name: string; title: string }[]; inCallList: boolean; lastDate: string | null; lastSource: string | null; enrich: EnrichMeta; doNotContact: boolean;
};
type SheetMail = { key: string; threadId: string; date: string; dir: string; by: string; n: number; subject?: string };
type Sheet = {
  contact: SheetContact; interactions: HistoryIx[]; notes: HistoryNote[]; mails: SheetMail[]; events: HistoryEvent[]; colleagues: (Colleague & { managerId: string | null })[];
  cfg: { ct: ValueItem[]; jc: ValueItem[]; ap: ValueItem[]; events: EventItem[]; users: { code: string; name: string }[]; types: string[]; typeColors: Record<string, string> };
  me: string; drafts: NoteDraftData[]; ai: { record: SummaryRecord | null; newSince: number; enabled: boolean }; fe: { enabled: boolean }; outreach: ProspectMessages[];
};
/** Mode « note de RDV » du bandeau : nouvelle note (ixId null) ou modification d'une note existante. */
type NoteMode = { ixId: string | null };

const IX_NEW = ["Voice note", "LinkedIn", "Email", "Call", "RDV"];
const OUTCOME_LABEL: Record<string, string> = { rdv: "RDV fixé", disc: "Discussion", int: "Intéressé", nr: "Pas de réponse", cb: "Rappeler", no: "Pas intéressé", bad: "Mauvais numéro" };
const EV_OUTCOME: Record<string, string> = { rdv: "RDV pris", int: "Intéressé", chat: "Simple échange", no: "Pas intéressé" };
const LI = <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect width="24" height="24" rx="4" fill="#0A66C2" /><path fill="#fff" d="M7.1 9.5h2.3V17H7.1zM8.2 6a1.35 1.35 0 1 1 0 2.7 1.35 1.35 0 0 1 0-2.7zM10.9 9.5h2.2v1h.1c.3-.6 1.1-1.2 2.2-1.2 2.4 0 2.8 1.6 2.8 3.6V17h-2.3v-3.6c0-.9 0-2-1.2-2s-1.4.9-1.4 1.9V17h-2.3z" /></svg>;

function readParam(): string | null { if (typeof window === "undefined") return null; return new URLSearchParams(window.location.search).get("c"); }
function setParam(id: string | null, push: boolean) {
  const u = new URL(window.location.href);
  if (id) u.searchParams.set("c", id); else u.searchParams.delete("c");
  const url = u.pathname + (u.search || "") + (id ? "" : u.hash);
  if (push) window.history.pushState(null, "", url); else window.history.replaceState(null, "", url);
}
function liUrl(v: string): string { if (!v) return ""; return /^https?:\/\//.test(v) ? v : `https://${v.replace(/^\/+/, "")}`; }

/**
 * Bandeau latéral « fiche contact » : s'ouvre au clic sur n'importe quel lien /contacts/<id> du CRM
 * (sauf clic modifié), ou via openContact(id). L'id est reflété dans ?c=<id>. Il n'y a plus de page contact dédiée.
 */
export default function ContactDrawer() {
  const [id, setId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [focusNew, setFocusNew] = useState(false);
  const [note, setNote] = useState<NoteMode | null>(null);
  const [prep, setPrep] = useState(false); // « Préparer un call ou un RDV » → note Notion
  const router = useRouter();
  const pathname = usePathname();
  const firstPath = useRef(pathname);
  const bodyRef = useRef<HTMLDivElement>(null);
  const newRef = useRef<HTMLTextAreaElement>(null);

  const open = useCallback((cid: string, fn = false, n: NoteMode | null = null) => { setParam(cid, true); setId(cid); setFocusNew(fn); setNote(n); }, []);
  const close = useCallback(() => { setParam(null, false); setId(null); setSheet(null); setErr(""); setNote(null); }, []);

  useEffect(() => { setId(readParam()); }, []);
  useEffect(() => {
    const onPop = () => setId(readParam());
    const onOpen = (e: Event) => { const d = (e as CustomEvent<{ id: string; focusNew?: boolean; note?: string }>).detail; if (d?.id) open(d.id, !!d.focusNew, d.note === undefined ? null : { ixId: d.note === "new" ? null : d.note }); };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.hasAttribute("data-full") || a.target === "_blank") return;
      const m = (a.getAttribute("href") ?? "").match(/^\/contacts\/([^/?#]+)(#nouvelle)?$/);
      if (!m || m[1] === "nouveau") return;
      e.preventDefault(); e.stopPropagation(); open(m[1], !!m[2]);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !note) close(); };
    window.addEventListener("popstate", onPop); window.addEventListener("sb:open-contact", onOpen); document.addEventListener("click", onClick, true); document.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("popstate", onPop); window.removeEventListener("sb:open-contact", onOpen); document.removeEventListener("click", onClick, true); document.removeEventListener("keydown", onKey); };
  }, [open, close, note]);
  // Changement de page (navigation Next) : le bandeau se ferme.
  useEffect(() => { if (firstPath.current !== pathname) { firstPath.current = pathname; setId(null); setSheet(null); setNote(null); } }, [pathname]);
  useEffect(() => { document.body.style.overflow = id ? "hidden" : ""; return () => { document.body.style.overflow = ""; }; }, [id]);

  const load = useCallback(async (cid: string, silent = false) => {
    if (!silent) { setLoading(true); setErr(""); }
    try {
      const r = await fetch(`/api/contacts/${encodeURIComponent(cid)}/sheet`, { cache: "no-store" });
      if (!r.ok) { setErr(r.status === 404 ? "Contact introuvable" : `Erreur ${r.status}`); setSheet(null); return; }
      setSheet((await r.json()) as Sheet);
    } catch { setErr("Impossible de charger la fiche"); } finally { if (!silent) setLoading(false); }
  }, []);
  useEffect(() => { if (id) { load(id); bodyRef.current?.scrollTo(0, 0); } }, [id, load]);
  useEffect(() => { if (sheet && focusNew && !loading) { newRef.current?.focus(); setFocusNew(false); } }, [sheet, focusNew, loading]);

  const reload = useCallback(() => { if (id) load(id, true); router.refresh(); }, [id, load, router]);
  const flash = (t: string, ms = 1800) => { setMsg(t); window.setTimeout(() => setMsg(""), ms); };

  if (!id) return null;
  const c = sheet?.contact;
  const name = c ? `${c.firstName} ${c.lastName}`.trim() || "(sans nom)" : "";
  const li = c ? liUrl(c.linkedinUrl) : "";
  return (
    <>
      <div className="scrim" onClick={close} data-testid="scrim" />
      <aside className={`drawer ${note ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={c ? `Contact ${name}` : "Contact"}>
        <header>
          {c && <span className="avatar" aria-hidden="true">{initials(c.firstName, c.lastName)}</span>}
          <div className="min-w-0 flex-1">
            {loading && !sheet && <div className="muted text-sm">Chargement…</div>}
            {err && <div className="text-sm text-[var(--red)]">{err}</div>}
            {c && (
              <>
                <h3>
                  <span>{name}</span>
                  {li && <a href={li} target="_blank" rel="noreferrer" className="inline-flex" title="Ouvrir le profil LinkedIn" aria-label="Profil LinkedIn">{LI}</a>}
                  <button type="button" className={`star ${c.isKeyPeople ? "on" : ""}`} title="Key people" aria-pressed={c.isKeyPeople} onClick={async () => { await toggleKeyPeople(c.id); reload(); }}>{c.isKeyPeople ? "★" : "☆"}</button>
                </h3>
                <div className="sub">{c.title || "Poste non renseigné"} chez <Link className="link" href={`/comptes/${c.accountId}`}>{c.accountName}</Link></div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <StatusSelect value={c.status} list={sheet!.cfg.ct} onChange={async (v) => { const r = await setContactField(c.id, "status", v); if (!r.ok) flash(r.error); reload(); }} />
                  <CallListButton contactId={c.id} on={c.inCallList} bad={c.badPhones.includes(c.phone)} />
                  {c.approachedBy && <span className="muted text-xs">Approché par {ownerName(c.approachedBy)}{c.approachChannel && ` · ${c.approachChannel}`}</span>}
                  {msg && <span className="pill pill-warn">{msg}</span>}
                </div>
              </>
            )}
          </div>
          <button type="button" className="xclose" onClick={close} aria-label="Fermer">×</button>
        </header>
        <div className="body" ref={bodyRef}>
          {sheet && c && note && (() => {
            const ix = note.ixId ? sheet.interactions.find((i) => i.id === note.ixId) : undefined;
            const initial: NoteInitial = ix
              ? { interactionId: ix.id, title: ix.title, date: ix.date, participantIds: ix.participants.filter((p) => p.id !== c.id).map((p) => p.id), body: ix.body, brief: ix.brief, withBrief: !!ix.brief, granola: ix.granola ?? null }
              : { interactionId: null, title: "", date: todayISO(), participantIds: [], body: "", brief: "", withBrief: true };
            const draft = sheet.drafts.find((d) => d.interactionId === (ix?.id ?? null)) ?? null;
            return <NoteEditor key={note.ixId ?? "new"} contactId={c.id} contactName={name} colleagues={colleagues(sheet)} initial={initial} draft={draft} aiEnabled={sheet.ai.enabled} onClose={() => { setNote(null); reload(); }} onSaved={() => { setNote(null); flash("Note enregistrée ✓"); reload(); }} />;
          })()}
          {sheet && c && prep && <NotionNoteModal contactId={c.id} contactName={name} accountName={c.accountName} colleagues={sheet.colleagues.map((x) => ({ id: x.id, firstName: x.firstName, lastName: x.lastName, title: x.title ?? "" }))} statuses={sheet.cfg.ct} aiEnabled={sheet.ai.enabled} onClose={() => setPrep(false)} onInternal={() => { setPrep(false); setNote({ ixId: null }); bodyRef.current?.scrollTo(0, 0); }} onCreated={(r) => { setPrep(false); flash(r.interactionId ? "Fiche créée dans Notion et RDV enregistré ✓" : "Fiche créée dans Notion ✓"); window.open(r.url, "_blank", "noopener"); reload(); router.refresh(); }} />}
          {sheet && c && !note && (
            <>
              <div className="quick">
                {c.email && <a href={`mailto:${c.email}`}>✉ {c.email}</a>}
                {c.phone && <a href={`tel:${c.phone.replace(/\s+/g, "")}`}>☎ {c.phone}</a>}
                {c.lastDate && <span className="muted self-center text-xs">Dernier contact {relDate(c.lastDate)}{c.lastSource && ` · ${c.lastSource}`}</span>}
              </div>
              <OutreachBlock contactId={c.id} items={sheet.outreach ?? []} doNotContact={c.doNotContact} me={sheet.me} onChange={reload} flash={flash} />
              <div className="mt-3">
                <AiSummary kind="contact_summary" entityId={c.id} title="Résumé IA" record={sheet.ai.record} newSince={sheet.ai.newSince} enabled={sheet.ai.enabled} hint="Synthèse de l'historique, des rencontres et des notes de RDV de ce contact." onChange={reload} />
              </div>
              <div className="sect">Nouvelle interaction</div>
              <NewForm contactId={c.id} users={sheet.cfg.users} me={sheet.me} textRef={newRef} draft={sheet.drafts.some((d) => !d.interactionId)} onDone={reload} onRdv={() => setPrep(true)} onDraft={() => { setNote({ ixId: null }); bodyRef.current?.scrollTo(0, 0); }} />
              <History sheet={sheet} onChange={reload} onEditNote={(ixId) => { setNote({ ixId }); bodyRef.current?.scrollTo(0, 0); }} />
              <div className="sect">Fiche</div>
              <Fields sheet={sheet} onChange={reload} flash={flash} />
              <div className="mt-4 flex items-center justify-end gap-2">
                <button type="button" className="btn-sm btn-danger" onClick={async () => { if (!confirm(`Supprimer ${name} ? (suppression logique, annulable dans Admin)`)) return; const r = await deleteContactInline(c.id); if (!r.ok) { flash(r.error); return; } close(); router.refresh(); }}>Supprimer le contact</button>
              </div>
            </>
          )}
        </div>
      </aside>
    </>
  );
}

/** Collègues du compte pour le sélecteur de participants (format attendu par NoteEditor). */
function colleagues(sheet: Sheet): Colleague[] { return sheet.colleagues.map((x) => ({ id: x.id, firstName: x.firstName, lastName: x.lastName, title: x.title })); }

function StatusSelect({ value, list, onChange }: { value: string; list: ValueItem[]; onChange: (v: string) => void }) {
  const it = list.find((v) => v.value === value);
  const opts = it ? list : [{ value, label: value, color: "s-grey", isSystem: false }, ...list];
  return <select className={`ps ${it?.color ?? "s-grey"}`} style={{ width: "auto", maxWidth: 220 }} value={value} aria-label="Statut du contact" onChange={(e) => onChange(e.target.value)}>{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
}

/** Nouvelle interaction rapide (voice note, LinkedIn, email, call) ; le type « RDV » ouvre directement l'éditeur de compte rendu. */
function NewForm({ contactId, users, me, textRef, draft, onDone, onRdv, onDraft }: { contactId: string; users: { code: string; name: string }[]; me: string; textRef: React.RefObject<HTMLTextAreaElement | null>; draft: boolean; onDone: () => void; onRdv: () => void; onDraft: () => void }) {
  const [type, setType] = useState("Voice note");
  const [date, setDate] = useState(todayISO());
  const [by, setBy] = useState(me);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const submit = () => {
    const fd = new FormData(); fd.set("contactId", contactId); fd.set("date", date); fd.set("type", type); fd.set("text", text); fd.set("authorCode", by);
    start(async () => { const r = await createInteraction(null, fd); if (!r.ok) { setErr(r.error); return; } setErr(""); setText(""); onDone(); });
  };
  return (
    <div className="ixform">
      <div className="flex flex-wrap items-center gap-1.5">
        {IX_NEW.map((t) => <button key={t} type="button" className={`chip ${type === t ? "on-navy" : ""}`} title={t === "RDV" ? "Préparer un call ou un RDV : crée la fiche dans la base de notes Notion du compte" : undefined} onClick={() => (t === "RDV" ? onRdv() : setType(t))}>{t}{t === "RDV" && " → Notion"}</button>)}
        {draft && <button type="button" className="ixdraft" onClick={onDraft}>Brouillon de CR en cours · Reprendre</button>}
      </div>
      <div className="row2">
        <input className="input" type="date" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value)} />
        <select className="input" aria-label="Par" value={by} onChange={(e) => setBy(e.target.value)}>{users.map((u) => <option key={u.code} value={u.code}>{u.name}</option>)}</select>
      </div>
      <textarea ref={textRef} className="input" rows={2} placeholder="Note : ce qui a été dit, prochaine étape" aria-label="Note" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit(); }} />
      {err && <div className="text-xs text-[var(--red)]">{err}</div>}
      <div className="flex justify-end"><button type="button" className="btn-sm btn-primary" disabled={pending} onClick={submit}>Ajouter l'interaction</button></div>
    </div>
  );
}

type Filter = "all" | "crm" | "gmail" | "notion" | "event";
function History({ sheet, onChange, onEditNote }: { sheet: Sheet; onChange: () => void; onEditNote: (ixId: string) => void }) {
  const { contact: c, interactions, notes, mails, events, colleagues, cfg } = sheet;
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<string | null>(null);
  const [, start] = useTransition();
  const metDate = (ev: HistoryEvent) => (ev.met?.at ? new Date(ev.met.at).toISOString().slice(0, 10) : "");
  const eventOfIx = new Map<string, HistoryEvent>();
  for (const ev of events) {
    if (!ev.met) continue;
    const ix = interactions.find((i) => i.id === ev.met?.ix) ?? interactions.find((i) => i.type === "Événement" && i.date === metDate(ev) && i.text.toLowerCase().startsWith(ev.label.toLowerCase()));
    if (ix) eventOfIx.set(ix.id, ev);
  }
  const merged = new Set(eventOfIx.values());
  const standalone = events.filter((e) => e.met && !merged.has(e));
  const isEv = (i: HistoryIx) => i.type === "Événement";
  type Item = { k: "ix"; date: string; ix: HistoryIx } | { k: "note"; date: string; note: HistoryNote } | { k: "mail"; date: string; mail: SheetMail } | { k: "event"; date: string; ev: HistoryEvent };
  const all: Item[] = [
    ...interactions.map((ix) => ({ k: "ix" as const, date: ix.date, ix })),
    ...notes.map((note) => ({ k: "note" as const, date: note.date, note })),
    ...mails.map((mail) => ({ k: "mail" as const, date: mail.date, mail })),
    ...standalone.map((ev) => ({ k: "event" as const, date: metDate(ev), ev })),
  ];
  const keep = (it: Item) => filter === "all" ? true : filter === "crm" ? it.k === "ix" && !isEv(it.ix) : filter === "gmail" ? it.k === "mail" : filter === "notion" ? it.k === "note" || (it.k === "ix" && (!!it.ix.notionUrl || isNote(it.ix))) : it.k === "event" || (it.k === "ix" && isEv(it.ix));
  const items = all.filter(keep).sort((a, b) => b.date.localeCompare(a.date));
  const counts: Record<Filter, number> = { all: all.length, crm: interactions.filter((i) => !isEv(i)).length, gmail: mails.length, notion: notes.length + interactions.filter((i) => i.notionUrl || isNote(i)).length, event: standalone.length + interactions.filter(isEv).length };
  const rdvDates = interactions.filter((i) => i.type === "RDV").map((i) => i.date);
  const toValues = (ix: HistoryIx): IxValues => ({ id: ix.id, version: ix.version, date: ix.date, type: ix.type, text: ix.text, notionUrl: ix.notionUrl, callOutcome: ix.callOutcome ?? "", secondMeetingDate: ix.secondMeetingDate ?? "", approved: ix.approved, participantIds: ix.participants.map((p) => p.id) });
  const LABEL: Record<Filter, string> = { all: "Tout", crm: "CRM", gmail: "Gmail", notion: "Notes", event: "Event" };
  return (
    <>
      <div className="sect">Historique <span className="muted font-normal">{counts.all}</span></div>
      <div className="mb-3 flex flex-wrap gap-1.5">{(["all", "crm", "gmail", "notion", "event"] as Filter[]).filter((f) => f === "all" || counts[f] > 0).map((f) => <button key={f} type="button" className={`chip ${filter === f ? "on" : ""}`} onClick={() => setFilter(f)}>{LABEL[f]}<span className="c">{counts[f]}</span></button>)}</div>
      <ul className="tl">
        {items.map((it) => {
          if (it.k === "ix") {
            const ix = it.ix;
            if (isNote(ix)) return <li key={ix.id}><NoteItem ix={ix} contactId={c.id} accountName={c.accountName} compact onEdit={() => onEditNote(ix.id)} onChange={onChange} onDelete={() => { if (confirm("Supprimer cette note ?")) start(async () => { await deleteInteraction(ix.id); onChange(); }); }} /></li>;
            if (editing === ix.id) return <li key={ix.id}><InteractionForm contactId={c.id} colleagues={colleagues} types={cfg.types} initial={toValues(ix)} onDone={() => { setEditing(null); onChange(); }} /></li>;
            const others = ix.participants.filter((p) => p.id !== c.id);
            const ev = eventOfIx.get(ix.id);
            const rdvAfter = ix.type !== "RDV" && rdvDates.some((d) => d > ix.date);
            return (
              <li key={ix.id}>
                <div className="when">
                  <span>{fmtDate(ix.date)}</span>
                  <span className="pill text-white" style={{ background: cfg.typeColors[ix.type] ?? "#C3CCD8" }}>{ix.type}</span>
                  {ev && <span className="pill pill-warn">{ev.label}{ev.met?.oc && ` · ${EV_OUTCOME[ev.met.oc] ?? ev.met.oc}`}</span>}
                  {ix.callOutcome && <span className="pill pill-navy">{OUTCOME_LABEL[ix.callOutcome] ?? ix.callOutcome}</span>}
                  {ix.secondMeetingDate && <span className="pill pill-ok">RDV en 2 temps · {fmtDate(ix.secondMeetingDate)}</span>}
                  {rdvAfter && <span className="pill pill-ok">RDV obtenu ensuite</span>}
                  {ix.source === "granola" && <span className="pill pill-navy">Granola</span>}
                  {ix.notionUrl && <a className="link" href={ix.notionUrl} target="_blank" rel="noreferrer">Notion ↗</a>}
                  {others.map((p) => <Link key={p.id} className="pill pill-navy" href={`/contacts/${p.id}`}>{p.name}</Link>)}
                  <span className="ml-auto">{ownerName(ix.authorCode)}</span>
                  <button type="button" className="x" title="Modifier" aria-label="Modifier l'interaction" onClick={() => setEditing(ix.id)}>✎</button>
                  <button type="button" className="x" title="Supprimer" aria-label="Supprimer l'interaction" onClick={() => { if (confirm("Supprimer cette interaction ?")) start(async () => { await deleteInteraction(ix.id); onChange(); }); }}>×</button>
                </div>
                {ix.text && <div className="what whitespace-pre-wrap">{ix.text}</div>}
              </li>
            );
          }
          if (it.k === "note") return <li key={it.note.pageKey}><div className="when"><span>{fmtDate(it.date)}</span><span className="pill bg-zinc-800 text-white">Note Notion</span></div><div className="what">{it.note.url ? <a className="link" href={it.note.url} target="_blank" rel="noreferrer">{it.note.title} ↗</a> : it.note.title}</div></li>;
          if (it.k === "mail") return <li key={it.mail.key}><div className="when"><span>{fmtDate(it.date)}</span><span className="pill bg-amber-500 text-white">Gmail</span><span className="ml-auto">{ownerName(it.mail.by)}</span></div><div className="what">{it.mail.dir === "out" ? "Email envoyé" : "Email reçu"}{it.mail.subject ? <> · <span className="font-medium">{it.mail.subject}</span></> : null} · {it.mail.n} message{it.mail.n > 1 ? "s" : ""} <a className="link ml-1 text-xs" href={`https://mail.google.com/mail/u/0/#all/${it.mail.threadId}`} target="_blank" rel="noreferrer">Ouvrir ↗</a></div></li>;
          return <li key={it.ev.eventId}><div className="when"><span>{fmtDate(it.date)}</span><span className="pill bg-orange-500 text-white">Événement</span><span className="font-medium text-[var(--navy)]">{it.ev.label}</span>{it.ev.met?.oc && <span className="pill pill-navy">{EV_OUTCOME[it.ev.met.oc] ?? it.ev.met.oc}</span>}<span className="ml-auto">{ownerName(it.ev.met?.by)}</span></div>{it.ev.met?.nt && <div className="what whitespace-pre-wrap">{it.ev.met.nt}</div>}</li>;
        })}
        {!items.length && <li className="muted">Aucun élément.</li>}
      </ul>
    </>
  );
}

function Txt({ label, field, value, wide, type, onSave, extra }: { label: string; field: SheetField; value: string; wide?: boolean; type?: string; onSave: (f: SheetField, v: string) => void; extra?: React.ReactNode }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const input = <input id={`cf-${field}`} className="input" type={type ?? "text"} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => { if (v !== value) onSave(field, v); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />;
  return <div className={`fld ${wide ? "wide" : ""}`}><label htmlFor={`cf-${field}`}>{label}</label>{extra ? <div className="fein">{input}{extra}</div> : input}</div>;
}
function Sel({ label, field, value, options, onSave, wide }: { label: string; field: SheetField; value: string; options: { value: string; label: string }[]; onSave: (f: SheetField, v: string) => void; wide?: boolean }) {
  const opts = value && !options.some((o) => o.value === value) ? [{ value, label: value }, ...options] : options;
  return <div className={`fld ${wide ? "wide" : ""}`}><label htmlFor={`cf-${field}`}>{label}</label><select id={`cf-${field}`} className="input" value={value} onChange={(e) => onSave(field, e.target.value)}><option value="">—</option>{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>;
}

function Fields({ sheet, onChange, flash }: { sheet: Sheet; onChange: () => void; flash: (t: string, ms?: number) => void }) {
  const { contact: c, colleagues, cfg } = sheet;
  const [notes, setNotes] = useState(c.notes);
  useEffect(() => setNotes(c.notes), [c.notes]);
  const save = async (field: SheetField, v: string) => { const r = await setContactField(c.id, field, v); if (!r.ok) flash(r.error); else flash("Enregistré ✓"); onChange(); };
  // Responsable possible : même compte, pas lui-même, pas un de ses subordonnés (directs ou non).
  const below = new Set<string>(); let frontier = [c.id];
  while (frontier.length) { const next = colleagues.filter((x) => x.managerId && frontier.includes(x.managerId) && !below.has(x.id)).map((x) => x.id); next.forEach((x) => below.add(x)); frontier = next; }
  const mgrOpts = colleagues.filter((x) => x.id !== c.id && !below.has(x.id)).sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, "fr"));
  const wrongEmail = !!c.email && c.badEmails.includes(c.email);
  const wrongPhone = !!c.phone && c.badPhones.includes(c.phone);
  return (
    <div className="fields tight">
      <Txt label="Prénom" field="firstName" value={c.firstName} onSave={save} />
      <Txt label="Nom" field="lastName" value={c.lastName} onSave={save} />
      <Txt label="Poste" field="title" value={c.title} wide onSave={save} />
      <Sel label="Catégorie" field="jobCategory" value={c.jobCategory} options={cfg.jc} onSave={save} />
      <Sel label="Approché par" field="approachedBy" value={c.approachedBy} options={cfg.users.map((u) => ({ value: u.code, label: u.name }))} onSave={save} />
      <div className="fld wide"><label htmlFor="cf-manager">Rapporte à</label>
        <select id="cf-manager" className="input" value={c.managerId} onChange={async (e) => { const r = await setManager(c.id, e.target.value || null); if (!r.ok) flash(r.error); onChange(); }}>
          <option value="">— Aucun responsable —</option>
          {mgrOpts.map((x) => <option key={x.id} value={x.id}>{x.firstName} {x.lastName}{x.title ? ` · ${x.title}` : ""}</option>)}
        </select>
      </div>
      <div className="fld wide"><label>Son équipe (N-1)</label>
        <div className="flex flex-wrap items-center gap-1.5">
          {c.reports.map((r) => <Link key={r.id} className="pill pill-navy" href={`/contacts/${r.id}`} title={r.title}>{r.name}</Link>)}
          <Link className="btn-sm" href={`/comptes/${c.accountId}`} title="L'organigramme du compte permet de rattacher les N-1 par glisser-déposer">{c.reports.length ? "Modifier dans l'organigramme" : "+ Définir son équipe dans l'organigramme"}</Link>
        </div>
      </div>
      <Txt label="Email" field="email" value={c.email} type="email" onSave={save} extra={<>
        <EnrichButton contactId={c.id} kind="em" meta={c.enrich ?? {}} enabled={sheet.fe.enabled} blocked={enrichBlockReason(c, "em") ?? undefined} onResult={(m) => { flash(m, 8000); onChange(); }} />
        {c.email && <button type="button" className={`feb wrong ${wrongEmail ? "on" : ""}`} title={wrongEmail ? "Annuler le signalement « wrong email »" : "Wrong email : signaler cet email comme faux"} aria-label="Signaler l'email comme faux" onClick={async () => { await flagBad(c.id, "email", c.email, !wrongEmail); onChange(); }}>✕</button>}
      </>} />
      <Txt label="Téléphone" field="phone" value={c.phone} onSave={save} extra={<>
        <EnrichButton contactId={c.id} kind="te" meta={c.enrich ?? {}} enabled={sheet.fe.enabled} blocked={enrichBlockReason(c, "te") ?? undefined} onResult={(m) => { flash(m, 8000); onChange(); }} />
        {c.phone && <button type="button" className={`feb wrong ${wrongPhone ? "on" : ""}`} title={wrongPhone ? "Annuler le signalement" : "Signaler un mauvais numéro"} aria-label={wrongPhone ? "Annuler le signalement du numéro" : "Signaler le numéro comme faux"} onClick={async () => { await flagBad(c.id, "phone", c.phone, !wrongPhone); onChange(); }}>✕</button>}
      </>} />
      {(c.badEmails.length > 0 || c.badPhones.length > 0) && <div className="fld wide text-xs text-[var(--red)]">{c.badEmails.length > 0 && <div>✉✕ Wrong email : {c.badEmails.join(", ")} · recherche FullEnrich bloquée</div>}{c.badPhones.length > 0 && <div>☎✕ Numéro{c.badPhones.length > 1 ? "s" : ""} signalé{c.badPhones.length > 1 ? "s" : ""} faux : {c.badPhones.join(", ")}</div>}</div>}
      <Txt label="Tél. secondaire" field="phone2" value={c.phone2} onSave={save} />
      <Txt label="Pays" field="country" value={c.country} onSave={save} />
      <Txt label="Ville" field="city" value={c.city} onSave={save} />
      <Txt label="LinkedIn" field="linkedinUrl" value={c.linkedinUrl} wide onSave={save} />
      <Txt label="Campagne" field="campaign" value={c.campaign} onSave={save} />
      <Sel label="Canal d'approche" field="approachChannel" value={c.approachChannel} options={cfg.ap} onSave={save} />
      <div className="fld wide"><label>Événements</label>
        <div className="flex flex-wrap gap-1.5">
          {[...cfg.events].sort((a, b) => (b.dateFrom ?? "").localeCompare(a.dateFrom ?? "")).map((e) => { const on = c.events.includes(e.id); return <button key={e.id} type="button" className={`evchip ${on ? "on" : ""}`} aria-pressed={on} onClick={async () => { const r = await toggleContactEvent(c.id, e.id, !on); if (!r.ok) flash(r.error); onChange(); }}>{e.label}{e.dateFrom && <span className="opacity-60">{fmtDate(e.dateFrom)}</span>}</button>; })}
          {!cfg.events.length && <span className="muted text-xs">Aucun événement défini.</span>}
        </div>
      </div>
      <div className="fld wide"><label htmlFor="cf-notes">Notes</label><textarea id="cf-notes" className="input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => { if (notes !== c.notes) save("notes", notes); }} /></div>
    </div>
  );
}
