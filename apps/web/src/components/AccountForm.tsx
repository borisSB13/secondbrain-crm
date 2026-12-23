"use client";
import { useState } from "react";
import useSWR from "swr";
import ValuePicker from "./ValuePicker";
import type { FieldValues } from "@/lib/queries/accounts";
import { useActionState } from "react";
import { useEditClose } from "./EditToggle";
import { createAccount, updateAccount } from "@/app/actions/accounts";
import type { ActionResult } from "@/app/actions/contacts";
import type { ValueItem } from "@/lib/config";
import { REGIONS } from "@sbcrm/core";

export type AccountFormValues = { id?: string; version?: number; name: string; region: string; country: string; ownerCode: string; isTarget: boolean; isQualified: boolean; employees: number | null; fieldReps: number | null; segment: string; status: string; industry: string; crmInPlace: string; nbaTool: string; rfpTool: string; voiceReporting: string; marketingTool: string; notes: string };

export default function AccountForm({ cfg, initial, onDone, onCreated, plain }: { cfg: { acc: ValueItem[]; users: { code: string; name: string }[] }; initial: AccountFormValues; onDone?: () => void; onCreated?: (id: string) => void; plain?: boolean }) {
  const close = useEditClose();
  const done = onDone ?? close ?? undefined;
  const action = initial.id ? updateAccount.bind(null, initial.id, initial.version ?? 1) : createAccount;
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(async (p, fd) => { const r = await action(p, fd); if (r?.ok) { if (!initial.id && onCreated && r.id) onCreated(r.id); else done?.(); } return r; }, null);
  const F = (name: keyof AccountFormValues, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div><label className="label">{label}</label><input className="input" name={name} defaultValue={initial[name] == null ? "" : String(initial[name])} {...props} /></div>
  );
  // Champs à choix : liste déroulante cherchable des valeurs existantes (avec le nombre de comptes), ajout d'une nouvelle valeur possible.
  const { data: fv } = useSWR<FieldValues>("/api/accounts/fields", (u: string) => fetch(u, { cache: "no-store" }).then((r) => r.json()), { revalidateOnFocus: false });
  type PickField = keyof FieldValues;
  const [picks, setPicks] = useState<Record<PickField, string>>({ country: initial.country, industry: initial.industry, crmInPlace: initial.crmInPlace, nbaTool: initial.nbaTool, rfpTool: initial.rfpTool, voiceReporting: initial.voiceReporting, marketingTool: initial.marketingTool });
  const P = (name: PickField, label: string) => (
    <div><label className="label">{label}</label><input type="hidden" name={String(name)} value={picks[name]} /><ValuePicker label={label} value={picks[name]} options={fv?.[name] ?? []} onChange={(v) => setPicks((x) => ({ ...x, [name]: v }))} /></div>
  );
  return (
    <form action={formAction} className={`${plain ? "" : "card "}flex flex-col gap-3`}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="col-span-2">{F("name", "Nom", { required: true })}</div>
        <div><label className="label">Statut</label><select className="input" name="status" defaultValue={initial.status}>{cfg.acc.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
        <div><label className="label">Propriétaire</label><select className="input" name="ownerCode" defaultValue={initial.ownerCode}><option value="">—</option>{cfg.users.map((u) => <option key={u.code} value={u.code}>{u.name}</option>)}</select></div>
        {P("country", "Pays")}<div><label className="label">Région commerciale</label><select className="input" name="region" defaultValue={initial.region}><option value="">Auto (selon le pays)</option>{[...REGIONS, ...(initial.region && !(REGIONS as readonly string[]).includes(initial.region) ? [initial.region] : [])].map((r) => <option key={r} value={r}>{r}</option>)}</select></div>{P("industry", "Industrie")}{F("segment", "Segment (Rx, OTC…)")}
        {F("employees", "Nb employés", { inputMode: "numeric" })}{F("fieldReps", "Commerciaux terrain", { inputMode: "numeric" })}
        <div className="col-span-2 flex items-end gap-5 pb-2"><label className="flex items-center gap-1.5 whitespace-nowrap text-sm"><input type="checkbox" name="isTarget" defaultChecked={initial.isTarget} /> ◆ Cible</label><label className="flex items-center gap-1.5 whitespace-nowrap text-sm"><input type="checkbox" name="isQualified" defaultChecked={initial.isQualified} /> Démo / qualifié</label></div>
        {P("crmInPlace", "CRM en place")}{P("nbaTool", "Solution NBA")}{P("rfpTool", "Tender / RFP")}{P("voiceReporting", "Voice reporting")}{P("marketingTool", "Outil marketing")}
      </div>
      <div><label className="label">Notes</label><textarea className="input min-h-20" name="notes" defaultValue={initial.notes} /></div>
      {state && !state.ok && <p className="text-sm text-[var(--red)]">{state.error}</p>}
      <div className="flex gap-2"><button className="btn-primary" disabled={pending}>{initial.id ? "Enregistrer" : "Créer le compte"}</button>{done && <button type="button" className="btn" onClick={done}>Annuler</button>}</div>
    </form>
  );
}
