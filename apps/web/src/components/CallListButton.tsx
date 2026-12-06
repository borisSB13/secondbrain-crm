"use client";
import { useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toggleCallList } from "@/app/actions/coldcall";

/** Bouton ☎ « à appeler » : ajoute / retire le contact de ma liste de cold call. */
export default function CallListButton({ contactId, on, bad, label }: { contactId: string; on: boolean; bad?: boolean; label?: boolean }) {
  const [opt, setOpt] = useOptimistic(on);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button type="button" disabled={pending} aria-pressed={opt} aria-label="À appeler"
      className={`btn-sm ${opt ? "border-[var(--navy)] bg-[var(--navy)] text-white" : bad ? "border-red-300 text-red-600" : ""}`}
      title={opt ? "Dans ta liste d'appels · cliquer pour retirer" : "Ajouter à ta liste d'appels"}
      onClick={() => start(async () => { setOpt(!opt); await toggleCallList(contactId); router.refresh(); })}>
      ☎{label && (opt ? " Dans ma liste d'appels" : " À appeler")}
    </button>
  );
}
