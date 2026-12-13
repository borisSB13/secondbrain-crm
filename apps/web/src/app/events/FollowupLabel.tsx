"use client";
import CalendarIcon from "@/components/CalendarIcon";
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
  if (!f) return canAdd && p.met ? <button type="button" className="btn-sm text-[var(--muted)]" disabled={pending} onClick={() => go("toggle")} title="Marquer un follow up à faire">⚑ Follow up</button> : null;
  if (f.rdv) return <button type="button" className="btn-sm border-[#bfe8d6] bg-[var(--green-soft)] text-[var(--green-dark)]" disabled={pending} onClick={() => go("unrdv")} title={`RDV pris le ${fd(f.rdv.at)}${f.rdv.by ? " par " + ownerName(f.rdv.by) : ""} · cliquer pour annuler`}><CalendarIcon /> RDV pris</button>;
  if (f.done) return <span className="inline-flex gap-1"><button type="button" className="btn-sm bg-[#eef1f5] text-[var(--muted)]" disabled={pending} onClick={() => go("undone")} title={`Follow up fait le ${fd(f.doneAt || f.at)}${f.doneBy ? " par " + ownerName(f.doneBy) : ""} · cliquer pour le remettre à faire`}>✓ Follow up fait</button><button type="button" className="btn-sm" disabled={pending} onClick={() => go("rdv")} title="Le follow up a donné un RDV">→ RDV</button></span>;
  return <span className="inline-flex items-center gap-1"><button type="button" className="btn-sm border-[#f3dfae] bg-[var(--amber-soft)] text-[#9a6614]" disabled={pending} onClick={() => go("done")} title="Follow up à faire · cliquer quand c'est fait">⚑ Follow up à faire</button><button type="button" className="text-[var(--muted)] hover:text-[var(--red)]" disabled={pending} onClick={() => go("toggle")} title="Retirer le follow up" aria-label="Retirer le follow up">×</button></span>;
}
