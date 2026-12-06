"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveEncounter } from "@/app/actions/events";
import { EVENT_OUTCOMES, EVENT_OUTCOME_ORDER, type EventOutcome } from "@sbcrm/core";

export const OC_STYLE: Record<EventOutcome, string> = { rdv: "border-emerald-500 bg-emerald-50", int: "border-emerald-300 bg-emerald-50/60", chat: "border-zinc-400 bg-zinc-50", no: "border-red-300 bg-red-50" };

/** Fiche de rencontre rapide (evSheetHTML de crm.html) : résultat, note, follow up. */
export default function EncounterSheet({ person, eventId, onClose, onSaved }: { person: { id: string; fn: string; ln: string; ti: string; an: string }; eventId: string; onClose: () => void; onSaved?: (msg: string) => void }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [oc, setOc] = useState<EventOutcome>("chat"); const [nt, setNt] = useState(""); const [fu, setFu] = useState(false); const [err, setErr] = useState("");
  const save = () => start(async () => {
    const r = await saveEncounter({ contactId: person.id, eventId, outcome: oc, note: nt, followup: fu });
    if (!r.ok) { setErr(r.error); return; }
    onSaved?.(r.message ?? ""); onClose(); router.refresh();
  });
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={onClose}>
      <div className="w-full max-w-lg rounded-lg bg-white p-4 shadow-xl" role="dialog" aria-modal="true" aria-label="Rencontre" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between"><div><h3 className="text-lg font-semibold">{person.fn} {person.ln}</h3><div className="muted text-xs">{person.an}{person.ti && ` · ${person.ti}`}</div></div><button type="button" className="text-xl text-zinc-400" onClick={onClose} aria-label="Fermer">×</button></div>
        <div className="mt-3 grid grid-cols-2 gap-2">{EVENT_OUTCOME_ORDER.map((k) => <button key={k} type="button" className={`rounded-md border-2 px-3 py-2 text-sm font-medium ${OC_STYLE[k]} ${oc === k ? "ring-2 ring-[var(--navy)]" : ""}`} onClick={() => setOc(k)}>{EVENT_OUTCOMES[k]}</button>)}</div>
        <textarea className="input mt-3 min-h-20" value={nt} onChange={(e) => setNt(e.target.value)} placeholder="Note rapide (ou dictée du clavier)…" autoFocus />
        <button type="button" className={`mt-2 w-full rounded-md border px-3 py-2 text-sm ${fu ? "border-amber-400 bg-amber-50 text-amber-900" : "border-zinc-300"}`} aria-pressed={fu} onClick={() => setFu(!fu)}>⚑ Follow up à faire</button>
        {err && <p className="mt-2 text-sm text-red-700">{err}</p>}
        <div className="mt-3 flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>Annuler</button><button type="button" className="btn-primary" disabled={pending} onClick={save}>Enregistrer</button></div>
      </div>
    </div>
  );
}
