"use client";
import { useEffect, useId, useRef, useState } from "react";

export type ComboOption = { value: string; label: string; hint?: string };
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

/**
 * Liste déroulante cherchable en plein texte : un champ texte qui filtre les options (libellé et indice),
 * navigation clavier (↑ ↓ Entrée Échap), clic pour choisir. Se comporte comme un <select> : value / onChange.
 */
export default function Combobox({ value, options, onChange, placeholder, ariaLabel, className, empty, disabled, keepOpenValue }: {
  value: string; options: ComboOption[]; onChange: (v: string) => void; placeholder?: string; ariaLabel: string; className?: string;
  /** Libellé de l'option vide (valeur "") ; absent = pas d'option vide. */ empty?: string; disabled?: boolean;
  /** Mode « action » : le champ reste vide après le choix (barre d'actions groupées). */ keepOpenValue?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const all: ComboOption[] = empty !== undefined ? [{ value: "", label: empty }, ...options] : options;
  const cur = all.find((o) => o.value === value);
  const shown = cur ? cur.label : value;
  const nq = norm(q);
  const items = nq ? all.filter((o) => norm(`${o.label} ${o.hint ?? ""}`).includes(nq)) : all;
  useEffect(() => { setHi(0); }, [q, open]);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) { setOpen(false); setQ(""); } };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, [open]);
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${hi}"]`)?.scrollIntoView({ block: "nearest" }); }, [hi]);
  const pick = (o: ComboOption) => { onChange(o.value); setOpen(false); setQ(""); };
  return (
    <div ref={box} className={`combo ${className ?? ""} ${disabled ? "off" : ""}`}>
      <input className="input" role="combobox" aria-label={ariaLabel} aria-expanded={open} aria-controls={`${id}-l`} aria-autocomplete="list" autoComplete="off" disabled={disabled}
        value={open ? q : keepOpenValue ? "" : shown} placeholder={open ? (shown || placeholder || "Rechercher…") : placeholder}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, items.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
          else if (e.key === "Enter") { e.preventDefault(); if (open && items[hi]) pick(items[hi]); }
          else if (e.key === "Escape") { setOpen(false); setQ(""); }
          else if (e.key === "Tab") { setOpen(false); setQ(""); }
        }} />
      <span className="caret" aria-hidden="true">▾</span>
      {open && (
        <div ref={list} id={`${id}-l`} className="combo-list" role="listbox">
          {items.length ? items.map((o, i) => (
            <button key={o.value || "∅"} type="button" role="option" aria-selected={o.value === value} data-i={i} className={`${i === hi ? "hi" : ""} ${o.value === value ? "cur" : ""}`}
              onMouseEnter={() => setHi(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(o)}>{o.label}{o.hint && <span className="muted"> · {o.hint}</span>}</button>
          )) : <div className="muted px-3 py-2 text-xs">Aucune option ne correspond.</div>}
        </div>
      )}
    </div>
  );
}
