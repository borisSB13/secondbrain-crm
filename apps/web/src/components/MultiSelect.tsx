"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { norm } from "@sbcrm/core";

export type Option = { value: string; label: string; count?: number };

/** Filtre multi-sélection avec recherche dans la liste déroulante et compteurs. */
export default function MultiSelect({ label, options, value, onChange, width = "w-56" }: { label: string; options: Option[]; value: string[]; onChange: (v: string[]) => void; width?: string }) {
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
  return (
    <div ref={ref} className="relative">
      <button type="button" className={`chip ${sel ? "on" : ""}`} onClick={() => setOpen(!open)}>
        {label}{sel ? ` · ${sel}` : ""} <span className="opacity-60">▾</span>
      </button>
      {open && (
        <div className={`absolute left-0 top-full z-40 mt-1 ${width} rounded-md border border-zinc-200 bg-white p-2 shadow-lg`}>
          <input autoFocus className="input mb-1 py-1" placeholder="Rechercher…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="max-h-64 overflow-auto">
            {shown.map((o) => (
              <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-zinc-50">
                <input type="checkbox" checked={value.includes(o.value)} onChange={() => toggle(o.value)} />
                <span className="flex-1 truncate">{o.label || <i className="muted">(vide)</i>}</span>
                {o.count != null && <span className="text-xs text-zinc-400">{o.count}</span>}
              </label>
            ))}
            {!shown.length && <div className="muted px-1 py-1 text-sm">Aucune valeur</div>}
          </div>
          {sel > 0 && <button type="button" className="btn-sm mt-1" onClick={() => onChange([])}>Effacer</button>}
        </div>
      )}
    </div>
  );
}
