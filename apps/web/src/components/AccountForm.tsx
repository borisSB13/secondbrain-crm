"use client";
import { useActionState } from "react";
import { useEditClose } from "./EditToggle";
import { createAccount, updateAccount } from "@/app/actions/accounts";
import type { ActionResult } from "@/app/actions/contacts";
import type { ValueItem } from "@/lib/config";

export type AccountFormValues = { id?: string; version?: number; name: string; region: string; country: string; ownerCode: string; isTarget: boolean; isQualified: boolean; employees: number | null; fieldReps: number | null; segment: string; status: string; industry: string; crmInPlace: string; nbaTool: string; rfpTool: string; voiceReporting: string; marketingTool: string; notes: string };

export default function AccountForm({ cfg, initial, onDone }: { cfg: { acc: ValueItem[]; users: { code: string; name: string }[] }; initial: AccountFormValues; onDone?: () => void }) {
  const close = useEditClose();
  const done = onDone ?? close ?? undefined;
  const action = initial.id ? updateAccount.bind(null, initial.id, initial.version ?? 1) : createAccount;
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(async (p, fd) => { const r = await action(p, fd); if (r?.ok) done?.(); return r; }, null);
  const F = (name: keyof AccountFormValues, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div><label className="label">{label}</label><input className="input" name={name} defaultValue={initial[name] == null ? "" : String(initial[name])} {...props} /></div>
  );
  return (
    <form action={formAction} className="card flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="col-span-2">{F("name", "Nom", { required: true })}</div>
        <div><label className="label">Statut</label><select className="input" name="status" defaultValue={initial.status}>{cfg.acc.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
        <div><label className="label">Propriétaire</label><select className="input" name="ownerCode" defaultValue={initial.ownerCode}><option value="">—</option>{cfg.users.map((u) => <option key={u.code} value={u.code}>{u.name}</option>)}</select></div>
        {F("country", "Pays")}{F("region", "Région commerciale")}{F("industry", "Industrie")}{F("segment", "Segment (Rx, OTC…)")}
        {F("employees", "Nb employés", { inputMode: "numeric" })}{F("fieldReps", "Commerciaux terrain", { inputMode: "numeric" })}
        <div className="flex items-end gap-4"><label className="flex items-center gap-1 text-sm"><input type="checkbox" name="isTarget" defaultChecked={initial.isTarget} /> ◆ Cible</label><label className="flex items-center gap-1 text-sm"><input type="checkbox" name="isQualified" defaultChecked={initial.isQualified} /> Démo / qualifié</label></div>
        <div />
        {F("crmInPlace", "CRM en place")}{F("nbaTool", "Solution NBA")}{F("rfpTool", "Outil RFP")}{F("voiceReporting", "Voice reporting")}{F("marketingTool", "Outil marketing")}
      </div>
      <div><label className="label">Notes</label><textarea className="input min-h-20" name="notes" defaultValue={initial.notes} /></div>
      {state && !state.ok && <p className="text-sm text-red-700">{state.error}</p>}
      <div className="flex gap-2"><button className="btn-primary" disabled={pending}>{initial.id ? "Enregistrer" : "Créer le compte"}</button>{done && <button type="button" className="btn" onClick={done}>Annuler</button>}</div>
    </form>
  );
}
