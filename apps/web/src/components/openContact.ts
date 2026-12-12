/** Ouvre la fiche d'un contact dans le bandeau latéral (écouté par ContactDrawer). */
export function openContact(id: string, opts?: { focusNew?: boolean }) {
  window.dispatchEvent(new CustomEvent("sb:open-contact", { detail: { id, focusNew: !!opts?.focusNew } }));
}
