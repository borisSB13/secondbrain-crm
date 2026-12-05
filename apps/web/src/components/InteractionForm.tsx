"use client";
import { useActionState, useState } from "react";
import { createInteraction, updateInteraction } from "@/app/actions/interactions";
import type { ActionResult } from "@/app/actions/contacts";
import { todayISO } from "@/lib/format";

export type Colleague = { id: string; firstName: string; lastName: string; title?: string };
export type IxValues = { id?: string; version?: number; date: string; type: string; text: string; notionUrl: string; callOutcome: string; secondMeetingDate: string; approved: boolean; participantIds: string[] };

const OUTCOMES: [string, string][] = [["rdv", "RDV fixé"], ["disc", "Discussion (sans RDV)"], ["int", "Intéressé"], ["nr", "Messagerie / pas de réponse"], ["cb", "Rappeler le…"], ["no", "Pas intéressé"], ["bad", "Mauvais numéro de téléphone"]];

/** Formulaire d'interaction (création ou édition) avec participants multiples au sein du compte. */
export default function InteractionForm({ contactId, colleagues, types, initial, onDone }: { contactId: string; colleagues: Colleague[]; types: string[]; initial?: IxValues; onDone?: () => void }) {
  const action = initial?.id ? updateInteraction.bind(null, initial.id, initial.version ?? 1) : createInteraction;
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(async (prev, fd) => { const r = await action(prev, fd); if (r.ok) onDone?.(); return r; }, null);
  const [type, setType] = useState(initial?.type ?? "Call");
  const [outcome, setOutcome] = useState(initial?.callOutcome ?? "");
  const [others, setOthers] = useState<string[]>(initial?.participantIds.filter((x) => x !== contactId) ?? []);
  const [pick, setPick] = useState("");
  const avail = colleagues.filter((c) => c.id !== contactId && !others.includes(c.id));
  return (
    <form action={formAction} className="flex flex-col gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3">
      <input type="hidden" name="contactId" value={contactId} />
      {others.map((id) => <input key={id} type="hidden" name="participantIds" value={id} />)}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <div><label className="label">Date</label><input className="input" type="date" name="date" defaultValue={initial?.date ?? todayISO()} required /></div>
        <div><label className="label">Type</label><select className="input" name="type" value={type} onChange={(e) => setType(e.target.value)}>{types.map((t) => <option key={t}>{t}</option>)}</select></div>
        {type === "Call" && (
          <div><label className="label">Résultat</label><select className="input" name="callOutcome" value={outcome} onChange={(e) => setOutcome(e.target.value)}><option value="">—</option>{OUTCOMES.map(([v, l], i) => <option key={v} value={v}>{i + 1}. {l}</option>)}</select></div>
        )}
        {type === "Call" && (outcome === "int" || outcome === "disc" || initial?.secondMeetingDate) && (
          <div><label className="label">RDV obtenu en 2 temps</label><input className="input" type="date" name="secondMeetingDate" defaultValue={initial?.secondMeetingDate ?? ""} /></div>
        )}
        <div className="col-span-2"><label className="label">Note Notion (URL)</label><input className="input" name="notionUrl" defaultValue={initial?.notionUrl ?? ""} placeholder="https://app.notion.com/p/…" /></div>
      </div>
      <div><label className="label">Texte</label><textarea className="input min-h-16" name="text" defaultValue={initial?.text ?? ""} placeholder="Compte rendu, message envoyé…" /></div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="label mb-0">Autres participants :</span>
        {others.map((id) => { const c = colleagues.find((x) => x.id === id); return <span key={id} className="chip on">{c ? `${c.firstName} ${c.lastName}` : id}<button type="button" className="ml-1 opacity-70" onClick={() => setOthers(others.filter((x) => x !== id))}>×</button></span>; })}
        {avail.length > 0 && (
          <select className="input w-auto py-1" value={pick} onChange={(e) => { if (e.target.value) { setOthers([...others, e.target.value]); setPick(""); } }}>
            <option value="">+ ajouter un collègue du compte</option>
            {avail.map((c) => <option key={c.id} value={c.id}>{c.firstName} {c.lastName}{c.title ? ` · ${c.title}` : ""}</option>)}
          </select>
        )}
        <label className="ml-auto flex items-center gap-1 text-sm"><input type="checkbox" name="approved" defaultChecked={initial?.approved} /> approuvé</label>
      </div>
      {state && !state.ok && <p className="text-sm text-red-700">{state.error}</p>}
      <div className="flex gap-2">
        <button className="btn-primary" disabled={pending}>{initial?.id ? "Enregistrer" : "Ajouter l'interaction"}</button>
        {onDone && <button type="button" className="btn" onClick={onDone}>Annuler</button>}
      </div>
    </form>
  );
}
