"use client";
import { useId, useState } from "react";
import { norm } from "@sbcrm/core";
import { useIndex } from "./useIndex";

type Ct = { id: string; fn: string; ln: string; an: string; ti: string; s: string };

/** Recherche d'un contact dans l'index (nom, compte, poste) : 30 résultats au plus, choix au clic ou à Entrée. */
export default function ContactPicker({ onPick, exclude, placeholder = "Rechercher un contact… (nom, compte)", ariaLabel = "Rechercher un contact", className = "" }: { onPick: (id: string) => void; exclude?: Set<string>; placeholder?: string; ariaLabel?: string; className?: string }) {
  const id = useId(); const { rows } = useIndex<Ct>("/api/contacts/index");
  const [q, setQ] = useState(""); const [open, setOpen] = useState(false); const [hi, setHi] = useState(0);
  const words = norm(q).split(/\s+/).filter(Boolean);
  const items = words.length ? rows.filter((r) => !exclude?.has(r.id) && words.every((w) => r.s.includes(w))).slice(0, 30) : [];
  const pick = (cid: string) => { onPick(cid); setQ(""); setOpen(false); setHi(0); };
  return (
    <div className={`combo ${className}`}>
      <input className="input" role="combobox" aria-label={ariaLabel} aria-expanded={open && items.length > 0} aria-controls={`${id}-l`} aria-autocomplete="list" autoComplete="off" placeholder={placeholder} value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, items.length - 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); } else if (e.key === "Enter" && items[hi]) { e.preventDefault(); pick(items[hi].id); } else if (e.key === "Escape") setOpen(false); }} />
      {open && items.length > 0 && (
        <div id={`${id}-l`} className="combo-list" role="listbox">
          {items.map((r, i) => <button key={r.id} type="button" role="option" aria-selected={i === hi} className={i === hi ? "hi" : ""} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(r.id)}>{r.fn} {r.ln}<small>{r.an}{r.ti ? ` · ${r.ti}` : ""}</small></button>)}
        </div>
      )}
    </div>
  );
}
