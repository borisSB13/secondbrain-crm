"use client";
import { useActionState } from "react";
import { saveCallSettings } from "@/app/actions/coldcall";
import type { ActionResult } from "@/app/actions/contacts";
import type { CallSettings } from "@sbcrm/core";

export default function CallSettingsForm({ settings }: { settings: CallSettings }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(saveCallSettings, null);
  return (
    <form action={action} className="card flex flex-wrap items-end gap-3 text-sm">
      <div className="w-full font-semibold">Session d'appels <span className="muted text-xs font-normal">délais de rappel automatiques</span></div>
      <label className="flex flex-col gap-1">Messagerie / pas de réponse : rappel à J+<input className="input w-24" type="number" name="nr" min={0} max={60} defaultValue={settings.nr} /></label>
      <label className="flex flex-col gap-1">Intéressé : rappel à J+<input className="input w-24" type="number" name="int" min={0} max={60} defaultValue={settings.int} /></label>
      <button className="btn" disabled={pending}>Enregistrer</button>
      {state && (state.ok ? <span className="text-xs text-emerald-700">Enregistré</span> : <span className="text-xs text-red-700">{state.error}</span>)}
    </form>
  );
}
