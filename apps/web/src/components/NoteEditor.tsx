"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { todayISO } from "@/lib/format";
import { saveNoteDraft, publishNote, discardNoteDraft, noteBrief, startGranolaNote, type NoteDraftData } from "@/app/actions/notes";
import GranolaButton from "./GranolaButton";
import { isHtmlNote, mdToHtml } from "@sbcrm/core";
import VoiceDictation from "./VoiceDictation";
import Markdown from "./Markdown";
import RichEditor, { type RichEditorHandle } from "./RichEditor";
import type { Colleague } from "./InteractionForm";

export type NoteInitial = { interactionId: string | null; title: string; date: string; participantIds: string[]; body: string; brief: string; withBrief: boolean; granola?: "await" | "done" | null };
type SaveState = { s: "idle" } | { s: "dirty" } | { s: "saving" } | { s: "saved"; at: string } | { s: "error"; m: string };

const AUTOSAVE_MS = 1200;
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

/**
 * Éditeur d'une note de RDV dans le panneau contact (WYSIWYG, corps en HTML ; les anciennes notes Markdown sont converties
 * à l'ouverture). Chaque modification est sauvegardée automatiquement (brouillon serveur, 1,2 s après la dernière frappe,
 * et à la fermeture) ; « Enregistrer la note » la publie dans l'historique.
 */
export default function NoteEditor({ contactId, contactName, colleagues, initial, draft, aiEnabled, onClose, onSaved, onLinked }: {
  contactId: string; contactName: string; colleagues: Colleague[]; initial: NoteInitial; draft: NoteDraftData | null; aiEnabled: boolean; onClose: () => void; onSaved: (id: string) => void;
  /** Note enregistrée par le bouton Granola : l'éditeur doit continuer sur cette interaction (nouvelle note → modification). */
  onLinked?: (id: string) => void;
}) {
  // Un brouillon plus récent que la note prend le dessus (reprise après fermeture ou rechargement).
  const start = draft ? { ...initial, title: draft.title, date: draft.date, participantIds: draft.participantIds, body: draft.body, brief: draft.brief, withBrief: draft.withBrief } : initial;
  const [title, setTitle] = useState(start.title);
  const [date, setDate] = useState(start.date || todayISO());
  const [participants, setParticipants] = useState<string[]>(start.participantIds);
  const [body, setBody] = useState(isHtmlNote(start.body) || !start.body ? start.body : mdToHtml(start.body));
  const [brief, setBrief] = useState(start.brief);
  const [withBrief, setWithBrief] = useState(start.withBrief);
  const [briefBusy, setBriefBusy] = useState(false);
  const [briefErr, setBriefErr] = useState("");
  const [save, setSave] = useState<SaveState>(draft ? { s: "saved", at: draft.updatedAt } : { s: "idle" });
  const [pubErr, setPubErr] = useState("");
  const [publishing, setPublishing] = useState(false);
  const edRef = useRef<RichEditorHandle>(null);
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

  // Dictée : première phrase de la session dans un nouveau paragraphe, les suivantes à la suite ; aperçu gris en direct.
  const dictate = (t: string, first: boolean) => { if (first) edRef.current?.insertText(t.trim()); else edRef.current?.appendText(t.trim()); };
  const preview = (t: string) => edRef.current?.setPreview(t);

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
  // Bouton Granola : la note est enregistrée (créée si besoin) et marquée en attente du résumé, puis l'app Granola est lancée.
  const startGranola = async (): Promise<boolean> => {
    if (timer.current) { window.clearTimeout(timer.current); timer.current = null; }
    setPubErr("");
    const r = await startGranolaNote(payload(), contactName);
    if (!r.ok) { setPubErr(r.error); return false; }
    touched.current = false;
    if (!initial.interactionId) onLinked?.(r.data.id);
    return true;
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
  // Participants : chips des contacts cochés + recherche plein texte dans les contacts du compte.
  const [q, setQ] = useState("");
  const nq = norm(q);
  const chosen = participants.map((id) => others.find((x) => x.id === id)).filter((x): x is Colleague => !!x);
  const found = nq ? others.filter((x) => !participants.includes(x.id) && norm(`${x.firstName} ${x.lastName} ${x.title ?? ""}`).includes(nq)).slice(0, 8) : [];
  const add = (id: string) => { setParticipants((p) => (p.includes(id) ? p : [...p, id])); setQ(""); touch(); };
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
        <span className="label">Participants</span>
        <div className="ppick">
          <span className="chip on-navy" title="Contact principal de la note">{contactName}</span>
          {chosen.map((x) => <button key={x.id} type="button" className="chip on" title="Retirer ce participant" aria-label={`Retirer ${x.firstName} ${x.lastName}`} onClick={() => { setParticipants((p) => p.filter((i) => i !== x.id)); touch(); }}>{x.firstName} {x.lastName}{x.title && <span className="c">{x.title}</span>}<span className="rm">×</span></button>)}
          <span className="relative min-w-[220px] flex-1">
            <input className="input" placeholder={others.length ? "+ Ajouter un participant (nom, poste)…" : "Aucun autre contact connu dans ce compte"} aria-label="Ajouter un participant" value={q} disabled={!others.length} onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && found[0]) { e.preventDefault(); add(found[0].id); } if (e.key === "Escape") setQ(""); }} />
            {nq && <div className="ppick-list" role="listbox" aria-label="Contacts du compte">
              {found.length ? found.map((x) => <button key={x.id} type="button" role="option" aria-selected={false} onClick={() => add(x.id)}><b>{x.firstName} {x.lastName}</b>{x.title && <span className="muted"> · {x.title}</span>}</button>) : <div className="muted px-3 py-2 text-xs">Aucun contact du compte ne correspond.</div>}
            </div>}
          </span>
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
      <div className="mt-3">
        <RichEditor ref={edRef} value={body} ariaLabel="Contenu de la note" placeholder="Compte rendu, décisions, prochaines étapes…" onChange={(h) => { setBody(h); touch(); }} onBlur={() => { if (touched.current) void flush(); }}
          extra={<span className="ml-auto inline-flex items-center gap-2"><GranolaButton state={initial.granola ?? null} onStart={startGranola} /><VoiceDictation onText={dictate} onInterim={preview} /></span>} />
      </div>
      {pubErr && <div className="mt-2 text-xs text-[var(--red)]">{pubErr}</div>}
      <div className="actions">
        <span className="muted text-xs">Crée une interaction « RDV » avec les participants choisis.</span>
        <span className="ml-auto flex gap-2">
          <button type="button" className="btn abandon" onClick={cancel}>{initial.interactionId ? "Abandonner les modifications" : "Abandonner"}</button>
          <button type="button" className="btn-primary save" disabled={publishing} onClick={publish}>{publishing ? "Enregistrement…" : "✓ Enregistrer la note"}</button>
        </span>
      </div>
    </div>
  );
}
