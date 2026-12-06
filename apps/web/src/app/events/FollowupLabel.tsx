"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import type { EvPerson } from "@/lib/queries/events";
import { setFollowup } from "@/app/actions/events";
import { ownerName } from "@/lib/format";
import { fuOf } from "@/lib/eventStats";

/** Étiquette de suivi après salon : follow up à faire / fait / RDV pris (fuLabel de crm.html). */
export default function FollowupLabel({ p, eventId, canAdd }: { p: EvPerson; eventId: string; canAdd?: boolean }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const f = fuOf(p);
  const go = (ch: Parameters<typeof setFollowup>[2]) => start(async () => { await setFollowup(p.id, eventId, ch); router.refresh(); });
  const fd = (t?: number) => (t ? new Date(t).toLocaleDateString("fr-FR") : "");
  if (!f) return canAdd && p.met ? <button type="button" className="btn-sm text-zinc-500" disabled={pending} onClick={() => go("toggle")} title="Marquer un follow up à faire">⚑ Follow up</button> : null;
  if (f.rdv) return <button type="button" className="btn-sm border-emerald-400 bg-emerald-50 text-emerald-800" disabled={pending} onClick={() => go("unrdv")} title={`RDV pris le ${fd(f.rdv.at)}${f.rdv.by ? " par " + ownerName(f.rdv.by) : ""} · cliquer pour annuler`}>📅 RDV pris</button>;
  if (f.done) return <span className="inline-flex gap-1"><button type="button" className="btn-sm border-zinc-400 bg-zinc-100" disabled={pending} onClick={() => go("undone")} title={`Follow up fait le ${fd(f.doneAt || f.at)}${f.doneBy ? " par " + ownerName(f.doneBy) : ""} · cliquer pour le remettre à faire`}>✓ Follow up fait</button><button type="button" className="btn-sm" disabled={pending} onClick={() => go("rdv")} title="Le follow up a donné un RDV">→ RDV</button></span>;
  return <span className="inline-flex gap-1"><button type="button" className="btn-sm border-amber-400 bg-amber-50 text-amber-900" disabled={pending} onClick={() => go("done")} title="Follow up à faire · cliquer quand c'est fait">⚑ Follow up à faire</button><button type="button" className="text-zinc-400 hover:text-zinc-700" disabled={pending} onClick={() => go("toggle")} title="Retirer le follow up">×</button></span>;
}
