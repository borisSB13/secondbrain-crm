"use client";
import { useState } from "react";

/** Logo Granola stylisé (bol), monochrome, aligné sur le texte. */
export const GranolaIcon = ({ size = 13 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 7.5h12a6 6 0 0 1-12 0Z" /><path d="M5 5.2c.4-1.4 1.6-2.2 3-2.2s2.6.8 3 2.2" /><path d="M1.5 7.5h13" />
  </svg>
);

/**
 * « Granola » dans l'éditeur de note : enregistre la note (marquée « en attente du résumé Granola ») puis tente d'ouvrir
 * l'application Granola (schéma granola://, meilleur effort) ; à la fin de la réunion, la synchro ajoute le résumé à cette note.
 */
export default function GranolaButton({ state, onStart }: { state: "await" | "done" | null; onStart: () => Promise<boolean> }) {
  const [busy, setBusy] = useState(false); const [launched, setLaunched] = useState(false);
  const go = async () => {
    if (busy) return; setBusy(true);
    const ok = await onStart(); setBusy(false);
    if (!ok) return;
    setLaunched(true);
    // Ouverture de l'app de bureau si le schéma granola:// est enregistré (le navigateur demande confirmation) ;
    // sinon rien ne se passe et le lien web reste proposé. Navigation de premier niveau : hors du champ de la CSP.
    try { window.location.assign("granola://"); } catch { /* schéma inconnu */ }
  };
  const done = state === "done";
  return (
    <span className="inline-flex items-center gap-1.5">
      <button type="button" className={`micbtn granbtn ${state === "await" || launched ? "wait" : ""} ${done ? "done" : ""}`} disabled={busy || done} onClick={go}
        title={done ? "Le résumé Granola a été ajouté à cette note" : state === "await" || launched ? "Note en attente du résumé Granola : il sera ajouté automatiquement à la fin de la réunion" : "Enregistrer la note et lancer Granola : le résumé de la réunion sera ajouté ici automatiquement"}>
        <GranolaIcon /> {busy ? "Enregistrement…" : done ? "Résumé Granola ajouté" : state === "await" || launched ? "Granola en attente" : "Granola"}
      </button>
      {launched && <a className="link text-xs" href="https://grano.la/app" target="_blank" rel="noreferrer">ouvrir Granola ↗</a>}
    </span>
  );
}
