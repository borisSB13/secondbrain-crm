"use client";
import { useActionState } from "react";
import { saveGranolaKey, type ActionResult } from "@/app/actions/profile";

export default function GranolaKeyForm({ connected }: { connected: boolean }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(saveGranolaKey, null);
  return (
    <form action={action} className="flex flex-col gap-2">
      <label className="label" htmlFor="grn">Clé personnelle Granola</label>
      <div className="flex gap-2">
        <input id="grn" name="key" type="password" className="input flex-1" placeholder={connected ? "Clé enregistrée · coller une nouvelle clé pour la remplacer" : "grn_…"} autoComplete="off" />
        <button type="submit" className="btn-primary" disabled={pending}>{pending ? "…" : "Enregistrer"}</button>
        {connected && <button type="submit" name="remove" value="1" className="btn" disabled={pending} formNoValidate>Retirer</button>}
      </div>
      {state && !state.ok && <div className="text-sm text-red-700">{state.error}</div>}
      {state?.ok && <div className="text-sm text-emerald-700">Clé enregistrée (chiffrée).</div>}
    </form>
  );
}
