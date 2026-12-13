"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { todayISO } from "@/lib/format";
import { saveNoteDraft, publishNote, discardNoteDraft, noteBrief, type NoteDraftData } from "@/app/actions/notes";
import VoiceDictation from "./VoiceDictation";
import Markdown from "./Markdown";
import type { Colleague } from "./InteractionForm";

export type NoteInitial = { interactionId: string | null; title: string; date: string; participantIds: string[]; body: string; brief: string; withBrief: boolean };
type SaveState = { s: "idle" } | { s: "dirty" } | { s: "saving" } | { s: "saved"; at: string } | { s: "error"; m: string };

const AUTOSAVE_MS = 1200;
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

/**
 * Éditeur d'une note de RDV dans le panneau contact. Chaque modification est sauvegardée automatiquement
 * (brouillon serveur, 1,2 s après la dernière frappe, et à la fermeture) ; « Enregistrer la note » la publie dans l'historique.
 */
export default function NoteEditor({ contactId, contactName, colleagues, initial, draft, aiEnabled, onClose, onSaved }: {
  contactId: string; contactName: string; colleagues: Colleague[]; initial: NoteInitial; draft: NoteDraftData | null; aiEnabled: boolean; onClose: () => void; onSaved: (id: string) => void;
}) {
  // Un brouillon plus récent que la note prend le dessus (reprise après fermeture ou rechargement).
  const start = draft ? { ...initial, title: draft.title, date: draft.date, participantIds: draft.participantIds, body: draft.body, brief: draft.brief, withBrief: draft.withBrief } : initial;
  const [title, setTitle] = useState(start.title);
  const [date, setDate] = useState(start.date || todayISO());
  const [participants, setParticipants] = useState<string[]>(start.participantIds);
  const [body, setBody] = useState(start.body);
  const [brief, setBrief] = useState(start.brief);
  const [withBrief, setWithBrief] = useState(start.withBrief);
  const [briefBusy, setBriefBusy] = useState(false);
  const [briefErr, setBriefErr] = useState("");
  const [preview, setPreview] = useState(false);
  const [interim, setInterim] = useState("");
  const [save, setSave] = useState<SaveState>(draft ? { s: "saved", at: draft.updatedAt } : { s: "idle" });
  const [pubErr, setPubErr] = useState("");
  const [publishing, setPublishing] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<number | null>(null);
  const latest = useRef({ title, date, participants, body, brief, withBrief });
  latest.current = { title, date, participants, body, brief, withBrief };
  const touched = useRef(false);

  const payload = useCallback(() => { const v = latest.current; return { contactId, interactionId: initial.interactionId, title: v.title, date: v.date, participantIds: v.participants, body: v.body, brief: v.brief, withBrief: v.withBrief }; }, [contactId, initial.interactionId]);

  const flush = useCallback(async () => {
    if (timer.current) { window.clearTimeout(timer.current); timer.current = null; }
    if (!touched.current) return;
    setSave({ s: "saving" });
    const r = await saveNoteDraft(payload());
    if (r.ok) { touched.current = false; setSave({ s: "saved", at: r.data.updatedAt }); } else setSave({ s: "error", m: r.error });
  }, [payload]);

  // Sauvegarde automatique : 1,2 s après la dernière modification.
  const touch = useCallback(() => {
    touched.current = true; setSave({ s: "dirty" });
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void flush(); }, AUTOSAVE_MS);
  }, [flush]);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  // Fermeture de l'onglet pendant la saisie : on tente une dernière sauvegarde.
  useEffect(() => { const h = () => { if (touched.current) void flush(); }; window.addEventListener("pagehide", h); return () => window.removeEventListener("pagehide", h); }, [flush]);

  const insert = (before: string, after = "", linePrefix = false) => {
    const ta = taRef.current; if (!ta) return;
    const s = ta.selectionStart, e = ta.selectionEnd; const v = ta.value;
    let next: string; let cursor: number;
    if (linePrefix) {
      const ls = v.lastIndexOf("\n", s - 1) + 1; const le = v.indexOf("\n", e); const end = le === -1 ? v.length : le;
      const lines = v.slice(ls, end).split("\n").map((l) => (l.startsWith(before) ? l.slice(before.length) : before + l));
      next = v.slice(0, ls) + lines.join("\n") + v.slice(end); cursor = ls + lines.join("\n").length;
    } else { const sel = v.slice(s, e) || "texte"; next = v.slice(0, s) + before + sel + after + v.slice(e); cursor = s + before.length + sel.length; }
    setBody(next); touch();
    requestAnimationFrame(() => { ta.focus(); ta.setSelectionRange(cursor, cursor); });
  };
  const dictate = (t: string) => { setBody((b) => (b.trimEnd() ? b.trimEnd() + "\n" : "") + "- " + t.trim()); touch(); };

  const genBrief = async () => {
    setBriefBusy(true); setBriefErr("");
    const r = await noteBrief(contactId, participants, date);
    setBriefBusy(false);
    if (!r.ok) { setBriefErr(r.error); return; }
    setBrief(r.data); setWithBrief(true); touch();
  };
  useEffect(() => { if (withBrief && !brief && aiEnabled && !briefBusy) void genBrief(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const publish = async () => {
    if (timer.current) { window.clearTimeout(timer.current); timer.current = null; }
    setPublishing(true); setPubErr("");
    const r = await publishNote(payload());
    setPublishing(false);
    if (!r.ok) { setPubErr(r.error); return; }
    touched.current = false; onSaved(r.data.id);
  };
  const cancel = async () => {
    if (timer.current) { window.clearTimeout(timer.current); timer.current = null; }
    const hasDraft = save.s !== "idle" || draft;
    if (hasDraft && !confirm("Abandonner ce brouillon ? Son contenu sera perdu.")) return;
    await discardNoteDraft(contactId, initial.interactionId); touched.current = false; onClose();
  };
  const back = async () => { await flush(); onClose(); };

  const status = save.s === "saving" ? "Enregistrement…" : save.s === "dirty" ? "Modifications non enregistrées" : save.s === "saved" ? `Brouillon enregistré à ${fmtTime(save.at)}` : save.s === "error" ? `Sauvegarde impossible : ${save.m}` : "Sauvegarde automatique";
  const others = colleagues.filter((x) => x.id !== contactId);
  // Comptes avec beaucoup de contacts : filtre texte, participants cochés toujours en tête, liste bornée en hauteur.
  const [q, setQ] = useState("");
  const nq = q.trim().toLowerCase();
  const shown = others.filter((x) => participants.includes(x.id) || !nq || `${x.firstName} ${x.lastName} ${x.title ?? ""}`.toLowerCase().includes(nq)).sort((x, y) => Number(participants.includes(y.id)) - Number(participants.includes(x.id)));
  return (
    <div className="noteed" data-testid="note-editor">
      <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
        <button type="button" className="link" onClick={back}>← Retour à la fiche</button>
        <span className="muted">· {initial.interactionId ? "Modification de la note" : "Nouvelle note de RDV"}</span>
        <span className={`ml-auto text-xs ${save.s === "error" ? "text-[var(--red)]" : "muted"}`} data-testid="note-save-state">{status}</span>
      </div>
      <div className="mt-3 grid grid-cols-[1fr_150px] gap-2">
        <div><label className="label" htmlFor="note-title">Titre</label><input id="note-title" className="input" value={title} placeholder={`RDV avec ${contactName}`} onChange={(e) => { setTitle(e.target.value); touch(); }} /></div>
        <div><label className="label" htmlFor="note-date">Date</label><input id="note-date" className="input" type="date" value={date} onChange={(e) => { setDate(e.target.value); touch(); }} /></div>
      </div>
      <div className="mt-2">
        <span className="label">Participants <span className="font-normal">· {contactName}{others.length ? " et" : ""}</span></span>
        {others.length > 8 && <input className="input mb-1.5" placeholder="Filtrer les collègues du compte…" aria-label="Filtrer les collègues" value={q} onChange={(e) => setQ(e.target.value)} />}
        <div className="flex max-h-32 flex-wrap content-start gap-1.5 overflow-auto">
          {others.length === 0 && <span className="muted text-xs">Aucun autre contact connu dans ce compte.</span>}
          {shown.map((x) => { const on = participants.includes(x.id); return <button key={x.id} type="button" className={`chip ${on ? "on" : ""}`} aria-pressed={on} onClick={() => { setParticipants((p) => (on ? p.filter((i) => i !== x.id) : [...p, x.id])); touch(); }}>{x.firstName} {x.lastName}{x.title && <span className="c">{x.title}</span>}</button>; })}
        </div>
      </div>
      <div className="callout mt-3">
        <input type="checkbox" id="note-brief" checked={withBrief} onChange={(e) => { setWithBrief(e.target.checked); touch(); if (e.target.checked && !brief) void genBrief(); }} disabled={!aiEnabled} />
        <label htmlFor="note-brief" className="min-w-0 flex-1">
          <b>✦ Brief « Contexte »</b> en tête de la note : dernières conversations, champs du compte, organigramme autour des participants.
          {!aiEnabled && <span className="muted"> IA désactivée.</span>}
          {aiEnabled && withBrief && <span className="muted"> {briefBusy ? "Génération…" : brief ? "Prêt." : ""} {!briefBusy && <button type="button" className="link" onClick={genBrief}>↻ Régénérer</button>}</span>}
          {briefErr && <span className="text-[var(--red)]"> {briefErr}</span>}
        </label>
      </div>
      {withBrief && brief && <details className="ctxbox mt-2"><summary>✦ Contexte (aperçu, inséré en tête de la note)</summary><Markdown src={brief} /></details>}
      <div className="toolbar mt-3">
        <button type="button" title="Titre" onClick={() => insert("## ", "", true)}>H2</button>
        <button type="button" title="Sous-titre" onClick={() => insert("### ", "", true)}>H3</button>
        <button type="button" title="Gras" className="font-bold" onClick={() => insert("**", "**")}>B</button>
        <button type="button" title="Italique" className="italic" onClick={() => insert("_", "_")}>I</button>
        <button type="button" title="Liste" onClick={() => insert("- ", "", true)}>• liste</button>
        <button type="button" title="Liste numérotée" onClick={() => insert("1. ", "", true)}>1. liste</button>
        <button type="button" title="Tâche" onClick={() => insert("- [ ] ", "", true)}>☐ tâche</button>
        <button type="button" title="Citation" onClick={() => insert("> ", "", true)}>❝</button>
        <VoiceDictation onText={dictate} onInterim={setInterim} />
        <button type="button" className={`ml-auto ${preview ? "on" : ""}`} aria-pressed={preview} onClick={() => setPreview((p) => !p)}>{preview ? "Éditer" : "Aperçu"}</button>
      </div>
      {preview
        ? <div className="editor mdv-wrap"><Markdown src={body || "_Note vide._"} /></div>
        : <textarea ref={taRef} className="editor" aria-label="Contenu de la note" placeholder={"## Compte rendu\n- …\n\n## Prochaines étapes\n- [ ] …"} value={body} onChange={(e) => { setBody(e.target.value); touch(); }} onBlur={() => { if (touched.current) void flush(); }} />}
      {interim && <div className="muted mt-1 text-xs">🎤 {interim}</div>}
      {pubErr && <div className="mt-2 text-xs text-[var(--red)]">{pubErr}</div>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="muted text-xs">Crée une interaction « RDV » avec les participants cochés.</span>
        <span className="ml-auto flex gap-2">
          <button type="button" className="btn" onClick={cancel}>{initial.interactionId ? "Abandonner les modifications" : "Abandonner"}</button>
          <button type="button" className="btn-primary" disabled={publishing} onClick={publish}>Enregistrer la note</button>
        </span>
      </div>
    </div>
  );
}
