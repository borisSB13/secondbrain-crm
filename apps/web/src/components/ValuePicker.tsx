"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { norm } from "@sbcrm/core";

export type PickOption = { value: string; count: number };

/**
 * Sélecteur de valeur éditable en ligne (industrie, CRM, NBA, tender) : bouton + liste déroulante
 * positionnée en fixe (elle sort des cellules à débordement caché), recherche, compteurs,
 * « Vider le champ » et, pour les listes ouvertes, « + Ajouter ».
 */
export default function ValuePicker({ value, options, onChange, closed = false, label, disabled }: { value: string; options: PickOption[]; onChange: (v: string) => void; closed?: boolean; label: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { const t = e.target as Node; if (box.current?.contains(t) || btn.current?.contains(t)) return; setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("scroll", close, true); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("scroll", close, true); document.removeEventListener("keydown", key); };
  }, [open]);
  const shown = useMemo(() => {
    const nq = norm(q).trim();
    return options.filter((o) => o.value && (!nq || norm(o.value).includes(nq))).sort((a, b) => (nq ? (norm(a.value).startsWith(nq) ? 0 : 1) - (norm(b.value).startsWith(nq) ? 0 : 1) : 0) || b.count - a.count || a.value.localeCompare(b.value, "fr")).slice(0, 60);
  }, [options, q]);
  const exact = q.trim() && options.some((o) => norm(o.value) === norm(q).trim());
  const pick = (v: string) => { setOpen(false); setQ(""); if (v !== value) onChange(v); };
  const toggle = () => {
    if (disabled) return;
    if (!open && btn.current) { const r = btn.current.getBoundingClientRect(); setPos({ top: Math.min(r.bottom + 4, window.innerHeight - 300), left: Math.min(r.left, window.innerWidth - 270) }); }
    setOpen(!open);
  };
  return (
    <>
      <button ref={btn} type="button" className="fpkbtn" onClick={toggle} aria-label={label} aria-haspopup="listbox" aria-expanded={open} disabled={disabled}>
        <span className="truncate">{value || <span className="muted">—</span>}</span><span className="caret">▾</span>
      </button>
      {open && (
        <div ref={box} className="ppick-list" style={pos} role="listbox" onClick={(e) => e.stopPropagation()}>
          <input autoFocus className="input mb-1 py-1 text-[12.5px]" placeholder={closed ? "Rechercher…" : "Rechercher ou ajouter…"} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !closed && q.trim()) pick(q.trim()); }} aria-label="Rechercher" />
          {value && <div className="ppick-it italic text-[var(--muted)]" onClick={() => pick("")}>— Vider le champ —</div>}
          {shown.map((o) => <div key={o.value} className={`ppick-it ${o.value === value ? "on" : ""}`} onClick={() => pick(o.value)}><span className="flex-1 truncate">{o.value}</span><span className="ti">{o.count} compte{o.count > 1 ? "s" : ""}</span></div>)}
          {!shown.length && closed && <div className="muted px-2 py-2 text-xs">Aucune valeur</div>}
          {!closed && q.trim() && !exact && <div className="ppick-it font-medium text-[var(--green-dark)]" onClick={() => pick(q.trim())}>+ Ajouter « {q.trim()} »</div>}
        </div>
      )}
    </>
  );
}
