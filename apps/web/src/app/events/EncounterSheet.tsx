"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveEncounter } from "@/app/actions/events";
import { EVENT_OUTCOMES, EVENT_OUTCOME_ORDER, type EventOutcome } from "@sbcrm/core";
import Modal from "@/components/Modal";

export const OC_STYLE: Record<EventOutcome, string> = { rdv: "oc-rdv", int: "oc-int", chat: "oc-cb", no: "oc-no" };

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
    <Modal label="Rencontre" title={`${person.fn} ${person.ln}`} sub={`${person.an}${person.ti ? ` · ${person.ti}` : ""}`} onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Annuler</button><button type="button" className="btn-primary" disabled={pending} onClick={save}>Enregistrer</button></>}>
      <div className="grid grid-cols-2 gap-2">{EVENT_OUTCOME_ORDER.map((k) => <button key={k} type="button" className={`oc ${OC_STYLE[k]} ${oc === k ? "sel" : ""}`} aria-pressed={oc === k} onClick={() => setOc(k)}><b>{EVENT_OUTCOMES[k]}</b></button>)}</div>
      <textarea className="input mt-3 min-h-24" value={nt} onChange={(e) => setNt(e.target.value)} placeholder="Note rapide (ou dictée du clavier)…" autoFocus />
      <button type="button" className={`mt-2 w-full rounded-lg border px-3 py-2 text-sm font-medium ${fu ? "border-[#f3dfae] bg-[var(--amber-soft)] text-[#9a6614]" : "border-[var(--line)] text-[var(--muted)] hover:border-[var(--navy)]"}`} aria-pressed={fu} onClick={() => setFu(!fu)}>⚑ Follow up à faire</button>
      {err && <p className="mt-2 text-sm text-[var(--red)]">{err}</p>}
    </Modal>
  );
}
