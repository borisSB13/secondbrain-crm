"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { norm } from "@sbcrm/core";

export type Option = { value: string; label: string; count?: number };

/**
 * Filtre multi-sélection avec recherche dans la liste déroulante et compteurs.
 * Mode « inc » (défaut) : `value` = valeurs incluses, rien = tout. Mode « exc » : `value` = valeurs exclues.
 * Avec `allLabel` (ex. « Tous pays »), le bouton prend le style de l'artefact (libellé « Tous pays », « Pharma, MedTech », « Toutes industries sauf CDMO »…).
 */
export default function MultiSelect({ label, options, value, onChange, width = "w-56", mode = "inc", allLabel, unit = "valeurs" }: { label: string; options: Option[]; value: string[]; onChange: (v: string[]) => void; width?: string; mode?: "inc" | "exc"; allLabel?: string; unit?: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, [open]);
  const shown = useMemo(() => { const nq = norm(q); return options.filter((o) => !nq || norm(o.label).includes(nq) || norm(o.value).includes(nq)).slice(0, 200); }, [options, q]);
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  const sel = value.length;
  const exc = mode === "exc";
  const checked = (v: string) => (exc ? !value.includes(v) : value.includes(v));
  const lab = (v: string) => options.find((o) => o.value === v)?.label ?? v;
  let text = allLabel ?? label; let active = false;
  if (allLabel) {
    if (!exc) { if (sel) { active = true; text = sel <= 2 ? value.map(lab).join(", ") : `${sel} ${unit}`; } }
    else { const all = options.map((o) => o.value), ex = value.filter((v) => all.includes(v)), inc = all.filter((v) => !ex.includes(v));
      if (ex.length) { active = true; text = !inc.length ? "Aucun coché" : inc.length <= 2 ? inc.map(lab).join(", ") : ex.length <= 2 ? `${allLabel} sauf ${ex.map(lab).join(", ")}` : `${inc.length} ${unit}`; } }
  }
  return (
    <div ref={ref} className="relative">
      {allLabel ? (
        <button type="button" className={`msbtn ${active ? "act" : ""}`} onClick={() => setOpen(!open)} title={text} aria-haspopup="true" aria-expanded={open}>{text}</button>
      ) : (
        <button type="button" className={`chip ${sel ? "on" : ""}`} onClick={() => setOpen(!open)}>
          {label}{sel ? ` · ${sel}` : ""} <span className="opacity-60">▾</span>
        </button>
      )}
      {open && (
        <div className={`absolute left-0 top-full z-40 mt-1 ${width} rounded-md border border-zinc-200 bg-white p-2 shadow-lg`}>
          <input autoFocus className="input mb-1 py-1" placeholder="Rechercher…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="max-h-64 overflow-auto">
            {shown.map((o) => (
              <label key={o.value} className="group flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-zinc-50">
                <input type="checkbox" checked={checked(o.value)} onChange={() => toggle(o.value)} />
                <span className="flex-1 truncate">{o.label || <i className="muted">(vide)</i>}</span>
                {o.count != null && <span className="text-xs text-zinc-400">{o.count}</span>}
                <button type="button" className="text-[10.5px] text-[var(--muted)] opacity-0 hover:text-[var(--navy)] group-hover:opacity-100" onClick={(e) => { e.preventDefault(); onChange(exc ? options.map((x) => x.value).filter((v) => v !== o.value) : [o.value]); }}>seul</button>
              </label>
            ))}
            {!shown.length && <div className="muted px-1 py-1 text-sm">Aucune valeur</div>}
          </div>
          {exc ? (
            <div className="mt-1 flex gap-1"><button type="button" className="btn-sm" onClick={() => onChange([])}>Tout cocher</button><button type="button" className="btn-sm" onClick={() => onChange(options.map((o) => o.value))}>Tout décocher</button></div>
          ) : sel > 0 && <button type="button" className="btn-sm mt-1" onClick={() => onChange([])}>Effacer</button>}
        </div>
      )}
    </div>
  );
}
