export type Awaiting = { id: string; accountId: string; at: string; emails: string[] };
/**
 * Choix de la note en attente d'un résumé Granola (bouton Granola de l'éditeur, `extra.granolaAwait`) : parmi les notes
 * de `me` du même jour (± 1 jour) sans résumé, celle dont un participant figure dans les invités, sinon la plus récente.
 */
export function chooseAwaiting(cands: Awaiting[], noteEmails: string[]): Awaiting | null {
  if (!cands.length) return null;
  const inv = new Set(noteEmails.map((e) => e.toLowerCase()));
  const hit = cands.filter((c) => c.emails.some((e) => inv.has(e.toLowerCase())));
  return [...(hit.length ? hit : cands)].sort((a, b) => b.at.localeCompare(a.at))[0];
}
