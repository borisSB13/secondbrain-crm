/** CSV « Excel France » : séparateur ;, BOM UTF-8, CRLF (identique aux exports de crm.html). */
export function csv(rows: (string | number | null | undefined)[][]): string {
  const q = (v: string | number | null | undefined) => { const s = String(v ?? ""); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return "﻿" + rows.map((r) => r.map(q).join(";")).join("\r\n");
}
