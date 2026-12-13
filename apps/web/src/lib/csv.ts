/** CSV « Excel France » : séparateur ;, BOM UTF-8, CRLF (identique aux exports de crm.html). */
export function csv(rows: (string | number | null | undefined)[][]): string {
  const q = (v: string | number | null | undefined) => { const s = typeof v === "string" ? neutralize(v) : String(v ?? ""); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return "﻿" + rows.map((r) => r.map(q).join(";")).join("\r\n");
}

/**
 * Injection de formule : une cellule qui commence par = @ (ou + - suivis de lettres, tabulation, retour chariot)
 * serait exécutée par Excel à l'ouverture. Préfixe apostrophe : Excel l'affiche comme du texte. Les numéros
 * de téléphone (« +33 6… ») et les nombres négatifs restent intacts.
 */
export function neutralize(s: string): string {
  return /^[=@\t\r]/.test(s) || /^[+-](?=.*[A-Za-z(])/.test(s) ? "'" + s : s;
}
