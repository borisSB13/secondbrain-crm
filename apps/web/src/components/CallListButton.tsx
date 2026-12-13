"use client";
import { useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toggleCallList } from "@/app/actions/coldcall";
import PhoneIcon from "./PhoneIcon";

/** Bouton « à appeler » (combiné vert, blanc sur fond vert quand le contact est dans la liste) : ajoute / retire le contact de ma liste de cold call. */
export default function CallListButton({ contactId, on, bad, label }: { contactId: string; on: boolean; bad?: boolean; label?: boolean }) {
  const [opt, setOpt] = useOptimistic(on);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button type="button" disabled={pending} aria-pressed={opt} aria-label="À appeler"
      className={`telbtn ${label ? "lbl" : ""} ${opt ? "on" : bad ? "bad" : ""}`}
      title={opt ? "Dans ta liste d'appels · cliquer pour retirer" : "Ajouter à ta liste d'appels"}
      onClick={() => start(async () => { setOpt(!opt); await toggleCallList(contactId); router.refresh(); })}>
      <PhoneIcon />{label && <span>{opt ? "Dans ma liste d'appels" : "À appeler"}</span>}
    </button>
  );
}
