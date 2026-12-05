"use client";
import { useTransition } from "react";
import { resolveSuggestion } from "@/app/actions/accounts";

const FIELD_LABEL: Record<string, string> = { sa: "Commerciaux terrain", crm: "CRM", nba: "NBA", rfp: "Outil RFP", vr: "Voice reporting", mk: "Outil marketing" };
export type Suggestion = { f: string; v: string; ev?: string; src?: string };

/** Pastilles « suggestion » de champs compte à accepter ou rejeter. */
export default function Suggestions({ accountId, items }: { accountId: string; items: Suggestion[] }) {
  const [pending, start] = useTransition();
  if (!items.length) return null;
  return (
    <div className="flex flex-col gap-1">
      {items.map((s, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 rounded-md border border-dashed border-amber-300 bg-amber-50 px-2 py-1 text-sm">
          <span className="rounded bg-amber-200 px-1.5 text-xs font-medium text-amber-900">suggestion</span>
          <b>{FIELD_LABEL[s.f] ?? s.f}</b> : {s.v}
          {s.ev && <span className="text-xs text-zinc-600" title={s.src}>« {s.ev.slice(0, 140)}{s.ev.length > 140 ? "…" : ""} »</span>}
          <span className="ml-auto flex gap-1">
            <button type="button" className="btn-sm" disabled={pending} onClick={() => start(() => { resolveSuggestion(accountId, s.f, s.v, true); })}>Accepter</button>
            <button type="button" className="btn-sm" disabled={pending} onClick={() => start(() => { resolveSuggestion(accountId, s.f, s.v, false); })}>Rejeter</button>
          </span>
        </div>
      ))}
    </div>
  );
}
