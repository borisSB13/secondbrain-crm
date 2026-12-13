"use client";
import { useEffect, useState } from "react";
import { mdExport, notePlain, noteToggleTask } from "@sbcrm/core";
import { fmtDate, ownerName } from "@/lib/format";
import { setNoteBody } from "@/app/actions/notes";
import Modal from "./Modal";
import Markdown from "./Markdown";
import NoteBody from "./NoteBody";
import { openContact } from "./openContact";

export type NoteView = { id: string; title: string; date: string; body: string; brief?: string; authorCode: string; source: string; participants: { id: string; name: string; isPrimary: boolean }[] };

/** Lecture d'une note de RDV en pop-up (les comptes rendus sont souvent longs) : brief IA repliable, corps avec cases à cocher, actions. */
export default function NoteModal({ note, contactId, accountName, onClose, onEdit, onChange }: { note: NoteView; contactId: string; accountName: string; onClose: () => void; onEdit?: () => void; onChange?: () => void }) {
  const [body, setBody] = useState(note.body);
  const [copied, setCopied] = useState(false);
  useEffect(() => setBody(note.body), [note.body]);
  const title = note.title || notePlain(note.body, 80) || "Note de RDV";
  const primary = note.participants.find((p) => p.isPrimary) ?? note.participants[0];
  const others = note.participants.filter((p) => p !== primary);
  const exportMd = () => {
    const md = mdExport({ title, date: fmtDate(note.date), account: accountName, participants: note.participants.map((p) => p.name), author: ownerName(note.authorCode), brief: note.brief ?? "", body });
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" })); a.download = `${note.date} ${title}`.replace(/[\\/:*?"<>|]+/g, "-").slice(0, 80) + ".md"; a.click(); URL.revokeObjectURL(a.href);
  };
  const copyLink = async () => { try { await navigator.clipboard.writeText(`${window.location.origin}/contacts/${contactId}#ix-${note.id}`); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { /* presse-papiers indisponible */ } };
  const onTask = async (n: number, done: boolean) => { const next = noteToggleTask(body, n, done); setBody(next); const r = await setNoteBody(note.id, next); if (r.ok) onChange?.(); else setBody(note.body); };
  const person = (p: { id: string; name: string }) => <button key={p.id} type="button" className="pill pill-navy" onClick={() => { onClose(); openContact(p.id); }}>{p.name}</button>;
  return (
    <Modal label={`Note : ${title}`} width="max-w-3xl" className="notemodal" onClose={onClose}
      title={<><span className="pill pill-ok">Note de RDV</span>{note.source === "granola" && <span className="pill pill-purple">Granola</span>}<span>{title}</span></>}
      sub={<span className="flex flex-wrap items-center gap-1.5">{fmtDate(note.date)}{note.authorCode && <> · {ownerName(note.authorCode)}</>} · {accountName}{primary && <> · {person(primary)}</>}{others.map(person)}</span>}
      footer={<>
        <button type="button" className="btn" onClick={exportMd}>Exporter .md</button>
        <button type="button" className="btn" onClick={copyLink}>{copied ? "Lien copié ✓" : "Copier le lien"}</button>
        <span className="flex-1" />
        <button type="button" className="btn" onClick={onClose}>Fermer</button>
        {onEdit && <button type="button" className="btn-primary" onClick={onEdit}>Modifier</button>}
      </>}>
      {note.brief && <details className="ctxbox mb-3"><summary>✦ Contexte (brief IA)</summary><Markdown src={note.brief} /></details>}
      <NoteBody src={body || "_Note sans contenu._"} onTask={body ? onTask : undefined} className="notefull" />
    </Modal>
  );
}
