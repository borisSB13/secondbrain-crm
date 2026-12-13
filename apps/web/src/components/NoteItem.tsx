"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { mdExport, mdPlain, mdToggleTask } from "@sbcrm/core";
import { fmtDate, ownerName } from "@/lib/format";
import { setNoteBody } from "@/app/actions/notes";
import Markdown from "./Markdown";
import type { HistoryIx } from "./ContactHistory";

/** Une interaction est une « note de RDV » dès qu'elle a un titre ou un corps Markdown. */
export const isNote = (ix: { title?: string; body?: string }) => !!(ix.title || ix.body);

/**
 * Note de RDV dans l'historique (bandeau et fiche complète) : repliée (titre, participants, aperçu) ou dépliée
 * (brief « Contexte » repliable, corps Markdown avec cases à cocher, actions).
 */
export default function NoteItem({ ix, contactId, accountName, onEdit, onDelete, onChange, compact }: {
  ix: HistoryIx; contactId: string; accountName: string; onEdit: () => void; onDelete: () => void; onChange: () => void; compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  // Corps local : les cases cochées changent tout de suite, la sauvegarde suit.
  const [body, setBody] = useState(ix.body);
  useEffect(() => setBody(ix.body), [ix.body]);
  useEffect(() => { if (typeof window !== "undefined" && window.location.hash === `#ix-${ix.id}`) setOpen(true); }, [ix.id]);
  const others = ix.participants.filter((p) => p.id !== contactId);
  const title = ix.title || mdPlain(ix.body, 80) || "Note de RDV";
  const exportMd = () => {
    const md = mdExport({ title, date: fmtDate(ix.date), account: accountName, participants: ix.participants.map((p) => p.name), author: ownerName(ix.authorCode), brief: ix.brief, body: ix.body });
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" })); a.download = `${ix.date} ${title}`.replace(/[\\/:*?"<>|]+/g, "-").slice(0, 80) + ".md"; a.click(); URL.revokeObjectURL(a.href);
  };
  const copyLink = async () => { try { await navigator.clipboard.writeText(`${window.location.origin}/contacts/${contactId}#ix-${ix.id}`); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { /* presse-papiers indisponible */ } };
  const onTask = async (n: number, done: boolean) => { const next = mdToggleTask(body, n, done); setBody(next); const r = await setNoteBody(ix.id, next); if (r.ok) onChange(); else setBody(ix.body); };
  return (
    <div id={`ix-${ix.id}`} data-testid="note-item">
      <div className="when">
        <span>{fmtDate(ix.date)}</span>
        <span className="pill pill-ok">Note de RDV</span>
        {ix.source === "granola" && <span className="pill pill-purple">Granola</span>}
        {!compact && others.map((p) => <Link key={p.id} className="pill pill-navy" href={`/contacts/${p.id}`}>{p.name}</Link>)}
        <span className="ml-auto">{ownerName(ix.authorCode)}</span>
        <button type="button" className="x" title="Modifier" aria-label="Modifier la note" onClick={onEdit}>✎</button>
        <button type="button" className="x" title="Supprimer" aria-label="Supprimer la note" onClick={onDelete}>×</button>
      </div>
      {!open ? (
        <button type="button" className="block w-full text-left" onClick={() => setOpen(true)} aria-expanded={false}>
          <div className="what"><b className="text-[var(--navy)]">{title}</b>{compact && others.length > 0 && <span className="muted text-[11.5px]"> · avec {others.map((p) => p.name).join(", ")}</span>}</div>
          {ix.body && <div className="noteprev">{mdPlain(ix.body, 220)}</div>}
          <div className="muted mt-0.5 text-[11.5px]">▼ Déplier</div>
        </button>
      ) : (
        <div className="notecard">
          <div className="flex items-start justify-between gap-2"><span className="ttl">{title}</span><button type="button" className="muted shrink-0 text-[11.5px]" onClick={() => setOpen(false)} aria-expanded>▲ Replier</button></div>
          {compact && others.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{others.map((p) => <Link key={p.id} className="pill pill-navy" href={`/contacts/${p.id}`}>{p.name}</Link>)}</div>}
          {ix.brief && <details className="ctxbox mt-2"><summary>✦ Contexte (brief IA)</summary><Markdown src={ix.brief} /></details>}
          <div className="mt-2"><Markdown src={body || "_Note sans contenu._"} onTask={body ? onTask : undefined} /></div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <button type="button" className="btn-sm" onClick={onEdit}>Modifier</button>
            <button type="button" className="btn-sm" onClick={exportMd}>Exporter .md</button>
            <button type="button" className="btn-sm" onClick={copyLink}>{copied ? "Lien copié ✓" : "Copier le lien"}</button>
          </div>
        </div>
      )}
    </div>
  );
}
