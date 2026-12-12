"use client";
import type { MergePick } from "@sbcrm/core";

/** Tableau champ par champ (mrgtbl de l'artefact) : identique / valeur de A / valeur de B, notes « garder les deux ». */
export default function MergeTable({ fields, a, b, nameA, nameB, picks, defaults, onPick, bothKey = "notes" }: { fields: [string, string][]; a: Record<string, string>; b: Record<string, string>; nameA: string; nameB: string; picks: Record<string, MergePick>; defaults: Record<string, MergePick>; onPick: (k: string, v: MergePick) => void; bothKey?: string }) {
  const opt = (k: string, side: MergePick, text: React.ReactNode, on: boolean) => <label className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2 py-1.5 text-[12.5px] ${on ? "border-[var(--green)] bg-[var(--green-soft)]" : "border-[var(--line)] bg-white"}`}><input type="radio" name={`mrg-${k}`} checked={on} onChange={() => onPick(k, side)} className="mt-0.5" /><span className="min-w-0 whitespace-pre-wrap break-words">{text}</span></label>;
  return (
    <div className="mt-3 overflow-x-auto"><table className="w-full text-[12.5px]"><thead><tr><th className="w-40">Champ</th><th>Conserver la valeur de <span style={{ color: "#7FD3B4" }}>{nameA}</span></th><th>… ou celle de <span style={{ color: "#F0D9AC" }}>{nameB}</span></th></tr></thead>
      <tbody>{fields.map(([k, l]) => { const va = a[k] ?? "", vb = b[k] ?? ""; const ch = picks[k] ?? defaults[k] ?? "a";
        if (va === vb) return <tr key={k} className="opacity-60"><td>{l}</td><td colSpan={2} className="muted">{va || "—"} <span className="text-[11px]">(identique)</span></td></tr>;
        return <>
          <tr key={k}><td>{l}</td><td>{opt(k, "a", va || <i className="muted">vide</i>, ch === "a")}</td><td>{opt(k, "b", vb || <i className="muted">vide</i>, ch === "b")}</td></tr>
          {k === bothKey && <tr key={k + "-both"}><td></td><td colSpan={2}>{opt(k, "both", "Garder les deux notes (concaténées)", ch === "both")}</td></tr>}
        </>; })}</tbody></table></div>
  );
}
