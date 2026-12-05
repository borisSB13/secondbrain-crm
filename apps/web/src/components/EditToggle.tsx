"use client";
import { createContext, useContext, useState, type ReactNode } from "react";

/** Fournit la fonction "fermer le formulaire" aux formulaires rendus dans EditToggle. */
export const EditCloseContext = createContext<(() => void) | null>(null);
export function useEditClose() { return useContext(EditCloseContext); }

/** Bascule affichage / formulaire d'édition (utilisable depuis un composant serveur : `form` est un élément). */
export default function EditToggle({ view, form, label = "Modifier" }: { view: ReactNode; form: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  if (open) return <EditCloseContext.Provider value={() => setOpen(false)}>{form}</EditCloseContext.Provider>;
  return <div className="relative">{view}<button type="button" className="btn-sm absolute right-3 top-3" onClick={() => setOpen(true)}>{label}</button></div>;
}
