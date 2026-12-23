"use client";
import { useState, useTransition } from "react";
import Modal from "./Modal";
import { createNotionNote } from "@/app/actions/notes";
import { todayISO } from "@/lib/format";

export type NotionColleague = { id: string; firstName: string; lastName: string; title: string };
/**
 * « Préparer un call ou un RDV » (spec §9) : titre, date, type, participants du compte, journalisation CRM, statut,
 * brief IA ; « Créer la fiche » crée la note dans la base de notes Notion du compte et ouvre le lien.
 */
export default function NotionNoteModal({ contactId, contactName, accountName, colleagues, statuses, aiEnabled, onClose, onCreated, onInternal }: { contactId: string; contactName: string; accountName: string; colleagues: NotionColleague[]; statuses: { value: string; label: string }[]; aiEnabled: boolean; onClose: () => void; onCreated: (r: { url: string; interactionId: string | null }) => void; onInternal?: () => void }) {
  const [pending, start] = useTransition(); const [err, setErr] = useState(""); const [stage, setStage] = useState("");
  const [type, setType] = useState<"Call" | "RDV" | "Prep">("RDV");
  const [title, setTitle] = useState(`${type} ${accountName} – ${contactName}`.trim());
  const [date, setDate] = useState(todayISO()); const [log, setLog] = useState(true); const [status, setStatus] = useState(""); const [withBrief, setWithBrief] = useState(aiEnabled);
  const [ids, setIds] = useState<string[]>([]); const [q, setQ] = useState("");
  const setT = (t: "Call" | "RDV" | "Prep") => { setTitle((cur) => (/^(Call|RDV|Prep) /.test(cur) ? cur.replace(/^(Call|RDV|Prep) /, t + " ") : cur)); setType(t); };
  const others = colleagues.filter((c) => c.id !== contactId);
  const hits = others.filter((c) => !ids.includes(c.id) && (!q.trim() || `${c.firstName} ${c.lastName} ${c.title}`.toLowerCase().includes(q.toLowerCase()))).slice(0, 8);
  const submit = () => {
    setErr(""); if (!title.trim()) { setErr("Indique un titre"); return; } if (!date) { setErr("Indique une date"); return; }
    setStage(withBrief ? "Brief IA puis création dans Notion…" : "Création dans Notion…");
    start(async () => { const r = await createNotionNote({ contactId, participantIds: ids, title, date, type, log, status, withBrief }); setStage(""); if (!r.ok) { setErr(r.error); return; } onCreated(r.data); });
  };
  return (
    <Modal label="Préparer un call ou un RDV" title="Préparer un call ou un RDV" sub={`${contactName} · ${accountName} · la fiche est créée dans la base de notes Notion du compte`} onClose={onClose}
      footer={<div className="flex w-full flex-wrap items-center gap-2">{err && <span className="text-sm text-[var(--red)]">{err}</span>}{stage && <span className="muted text-xs">{stage}</span>}<span className="flex-1" /><button type="button" className="btn" onClick={onClose}>Annuler</button><button type="button" className="btn-primary" disabled={pending} onClick={submit}>{pending ? "Création…" : "Créer la fiche"}</button></div>}>
      <div className="grid gap-3">
        <div className="fld"><span>Type</span><span className="seg sm" role="group" aria-label="Type">{(["Call", "RDV", "Prep"] as const).map((t) => <button key={t} type="button" className={type === t ? "on" : ""} aria-pressed={type === t} onClick={() => setT(t)}>{t}</button>)}</span></div>
        <label className="fld"><span>Titre</span><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Titre de la note" /></label>
        <label className="fld"><span>Date</span><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date de la note" /></label>
        <div className="fld"><span>Autres participants du compte</span>
          {ids.length > 0 && <div className="mb-1 flex flex-wrap gap-1">{ids.map((id) => { const c = others.find((x) => x.id === id); return c ? <span key={id} className="chip on">{c.firstName} {c.lastName}<button type="button" className="ml-1" onClick={() => setIds((v) => v.filter((x) => x !== id))} aria-label={`Retirer ${c.firstName} ${c.lastName}`}>×</button></span> : null; })}</div>}
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ajouter un participant…" aria-label="Ajouter un participant" />
          {hits.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{hits.map((c) => <button key={c.id} type="button" className="chip" onClick={() => { setIds((v) => [...v, c.id]); setQ(""); }}>{c.firstName} {c.lastName}{c.title ? <span className="muted"> · {c.title.slice(0, 30)}</span> : null}</button>)}</div>}
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={log} disabled={type === "Prep"} onChange={(e) => setLog(e.target.checked)} /> Journaliser dans le CRM (interaction {type === "Prep" ? "— jamais pour une préparation" : type === "Call" ? "Call" : "RDV"})</label>
        <label className="fld"><span>Statut des contacts après la note</span><select className="input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Statut"><option value="">Automatique (« Pas adressé » → « Contacté »{type === "Prep" ? ", sauf pour Prep" : ""})</option>{statuses.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
        {aiEnabled && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={withBrief} onChange={(e) => setWithBrief(e.target.checked)} /> Brief IA « Contexte » en tête de la note (dernières conversations, champs du compte)</label>}
        <p className="muted text-xs">S’il n’y a aucune base de notes dans la page Notion du compte, la fiche est créée comme sous-page de la page du compte.{onInternal && <> Sans Notion : <button type="button" className="underline" onClick={onInternal}>rédiger une note dans le CRM</button>.</>}</p>
      </div>
    </Modal>
  );
}
