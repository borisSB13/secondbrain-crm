"use client";
import { useEffect, useState } from "react";
import { notePlain } from "@sbcrm/core";
import { fmtDate, ownerName } from "@/lib/format";
import dynamic from "next/dynamic";
const NoteModal = dynamic(() => import("./NoteModal"), { ssr: false });
import type { HistoryIx } from "./history";

/** Une interaction est une « note de RDV » dès qu'elle a un titre ou un corps. */
export const isNote = (ix: { title?: string; body?: string }) => !!(ix.title || ix.body);

/**
 * Note de RDV dans l'historique du bandeau : ligne repliée (titre, participants, aperçu) ; la lecture complète
 * s'ouvre dans une pop-up (NoteModal), les comptes rendus étant souvent longs.
 */
export default function NoteItem({ ix, contactId, accountName, onEdit, onDelete, onChange }: {
  ix: HistoryIx; contactId: string; accountName: string; onEdit: () => void; onDelete: () => void; onChange: () => void; compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (typeof window !== "undefined" && window.location.hash === `#ix-${ix.id}`) setOpen(true); }, [ix.id]);
  const others = ix.participants.filter((p) => p.id !== contactId);
  const title = ix.title || notePlain(ix.body, 80) || "Note de RDV";
  return (
    <div id={`ix-${ix.id}`} data-testid="note-item">
      <div className="when">
        <span>{fmtDate(ix.date)}</span>
        <span className="pill pill-ok">Note de RDV</span>
        {ix.source === "granola" && <span className="pill pill-purple">Granola</span>}{ix.source === "notion" && <span className="pill pill-purple">Notion</span>}
        <span className="ml-auto">{ownerName(ix.authorCode)}</span>
        <button type="button" className="x" title="Modifier" aria-label="Modifier la note" onClick={onEdit}>✎</button>
        <button type="button" className="x" title="Supprimer" aria-label="Supprimer la note" onClick={onDelete}>×</button>
      </div>
      <button type="button" className="block w-full text-left" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <div className="what"><b className="text-[var(--navy)]">{title}</b>{others.length > 0 && <span className="muted text-[11.5px]"> · avec {others.map((p) => p.name).join(", ")}</span>}</div>
        {ix.body && <div className="noteprev">{notePlain(ix.body, 220)}</div>}
        <div className="mt-0.5 text-[11.5px] text-[var(--green-dark)]">↗ Ouvrir la note</div>
      </button>
      {open && <NoteModal note={ix} contactId={contactId} accountName={accountName} onClose={() => setOpen(false)} onEdit={() => { setOpen(false); onEdit(); }} onChange={onChange} />}
    </div>
  );
}
