"use client";
import { useState } from "react";
import Combobox from "./Combobox";
import { useActionState } from "react";
import { useEditClose } from "./EditToggle";
import { createContact, updateContact, type ActionResult } from "@/app/actions/contacts";
import type { ValueItem, EventItem } from "@/lib/config";
import type { Colleague } from "./InteractionForm";

export type ContactFormValues = {
  id?: string; version?: number; accountId: string; firstName: string; lastName: string; title: string; email: string; phone: string; phone2: string; linkedinUrl: string;
  status: string; approachChannel: string; approachedBy: string; jobCategory: string; isKeyPeople: boolean; campaign: string; country: string; city: string; cityCountry: string; managerId: string; notes: string; events: string[];
};
type Cfg = { ct: ValueItem[]; jc: ValueItem[]; ap: ValueItem[]; events: EventItem[]; users: { code: string; name: string }[] };

export default function ContactForm({ cfg, initial, accounts, colleagues, onDone, onCreated, onAccountChange, plain }: { cfg: Cfg; initial: ContactFormValues; accounts: { id: string; name: string }[]; colleagues: Colleague[]; onDone?: () => void; onCreated?: (id: string) => void; onAccountChange?: (accountId: string) => void; plain?: boolean }) {
  const close = useEditClose();
  const done = onDone ?? close ?? undefined;
  const action = initial.id ? updateContact.bind(null, initial.id, initial.version ?? 1) : createContact;
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(async (p, fd) => { const r = await action(p, fd); if (r?.ok) { if (!initial.id && onCreated && r.id) onCreated(r.id); else done?.(); } return r; }, null);
  const F = (name: keyof ContactFormValues, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div><label className="label">{label}</label><input className="input" name={name} defaultValue={String(initial[name] ?? "")} {...props} /></div>
  );
  const [acc, setAcc] = useState(initial.accountId); const [mgr, setMgr] = useState(initial.managerId);
  const Sel = (name: keyof ContactFormValues, label: string, opts: { value: string; label: string }[], allowEmpty = true) => (
    <div><label className="label">{label}</label><select className="input" name={name} defaultValue={String(initial[name] ?? "")}>{allowEmpty && <option value="">—</option>}{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
  );
  return (
    <form action={formAction} className={`${plain ? "" : "card "}flex flex-col gap-3`}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="col-span-2"><label className="label">Compte</label><input type="hidden" name="accountId" value={acc} required /><Combobox className="w-full" ariaLabel="Compte" placeholder="Rechercher un compte…" value={acc} options={accounts.map((a) => ({ value: a.id, label: a.name }))} onChange={(v) => { setAcc(v); setMgr(""); onAccountChange?.(v); }} /></div>
        {F("firstName", "Prénom")}{F("lastName", "Nom")}
        <div className="col-span-2">{F("title", "Intitulé de poste")}</div>
        {Sel("jobCategory", "Catégorie de poste", cfg.jc)}
        <div className="flex items-end"><label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isKeyPeople" defaultChecked={initial.isKeyPeople} /> ★ Key people</label></div>
        {F("email", "Email", { type: "email" })}{F("phone", "Téléphone")}{F("phone2", "Téléphone 2")}{F("linkedinUrl", "LinkedIn (URL)")}
        {Sel("status", "Statut", cfg.ct, false)}{Sel("approachChannel", "Canal d'approche", cfg.ap)}
        {Sel("approachedBy", "Approché par", cfg.users.map((u) => ({ value: u.code, label: u.name })))}
        {F("campaign", "Campagne")}
        {F("city", "Ville")}{F("cityCountry", "Pays de la ville")}{F("country", "Pays")}
        <div><label className="label">Manager</label><input type="hidden" name="managerId" value={mgr} /><Combobox className="w-full" ariaLabel="Manager" placeholder="Rechercher un contact du compte…" empty="—" value={mgr} options={colleagues.filter((c) => c.id !== initial.id).map((c) => ({ value: c.id, label: `${c.firstName} ${c.lastName}`.trim(), hint: c.title || undefined }))} onChange={setMgr} /></div>
      </div>
      <div>
        <div className="label">Évènements</div>
        <div className="flex flex-wrap gap-x-4 gap-y-1">{cfg.events.map((e) => <label key={e.id} className="flex items-center gap-1 text-sm"><input type="checkbox" name="events" value={e.id} defaultChecked={initial.events.includes(e.id)} />{e.label}</label>)}</div>
      </div>
      <div><label className="label">Notes</label><textarea className="input min-h-20" name="notes" defaultValue={initial.notes} /></div>
      {state && !state.ok && <p className="text-sm text-[var(--red)]">{state.error}</p>}
      <div className="flex gap-2"><button className="btn-primary" disabled={pending}>{initial.id ? "Enregistrer" : "Créer le contact"}</button>{done && <button type="button" className="btn" onClick={done}>Annuler</button>}</div>
    </form>
  );
}
