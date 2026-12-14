"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { norm } from "@sbcrm/core";
import { useIndex } from "./useIndex";
import { ownerName } from "@/lib/format";

type Acc = { id: string; n: string; r: string; co: string; o: string; nc: number; st: string };

/**
 * Sélecteur de compte (ipkCell / cmpsel de l'artefact) : bouton + liste fixe (portail dans <body>, donc jamais coupée par un
 * tableau défilant ni décalée par un ancêtre transformé) avec recherche, sous-titre
 * région · pays · owner · N contacts, et en option « + Nouveau compte » quand le nom n'existe pas.
 */
export default function AccountPicker({ value, name, onPick, onNew, placeholder = "Choisir un compte…", label = "Compte", className = "", autoOpen }: { value: string | null; name?: string; onPick: (id: string, name: string) => void; onNew?: (name: string) => void; placeholder?: string; label?: string; className?: string; autoOpen?: boolean }) {
  const { rows } = useIndex<Acc>("/api/accounts/index");
  const [open, setOpen] = useState(!!autoOpen);
  const [q, setQ] = useState("");
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const btn = useRef<HTMLButtonElement>(null); const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { const t = e.target as Node; if (box.current?.contains(t) || btn.current?.contains(t)) return; setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", key); };
  }, [open]);
  useEffect(() => { if (open && btn.current) { const r = btn.current.getBoundingClientRect(); setPos({ top: Math.min(r.bottom + 4, window.innerHeight - 310), left: Math.min(r.left, window.innerWidth - 300) }); } }, [open]);
  const shown = useMemo(() => { const nq = norm(q).trim(); return rows.filter((a) => !nq || norm(a.n).includes(nq)).sort((x, y) => (nq ? (norm(x.n).startsWith(nq) ? 0 : 1) - (norm(y.n).startsWith(nq) ? 0 : 1) : 0) || y.nc - x.nc || x.n.localeCompare(y.n, "fr")).slice(0, 40); }, [rows, q]);
  const exact = q.trim() && rows.some((a) => norm(a.n) === norm(q).trim());
  const cur = value ? rows.find((a) => a.id === value) : null;
  const shownName = cur?.n ?? name ?? "";
  return (
    <>
      <button ref={btn} type="button" className={`fpkbtn ${className}`} onClick={() => setOpen(!open)} aria-label={label} aria-haspopup="listbox" aria-expanded={open}>
        <span className="truncate">{shownName || <span className="muted">{placeholder}</span>}</span><span className="caret">▾</span>
      </button>
      {open && createPortal(
        <div ref={box} className="ppick-list w-72" style={{ ...pos, position: "fixed" }} role="listbox" onClick={(e) => e.stopPropagation()}>
          <input autoFocus className="input mb-1 py-1 text-[12.5px]" placeholder="Rechercher un compte…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un compte" />
          {shown.map((a) => <div key={a.id} className={`ppick-it ${a.id === value ? "on" : ""}`} onClick={() => { setOpen(false); setQ(""); onPick(a.id, a.n); }}><span className="min-w-0 flex-1"><div className="truncate">{a.n}</div><div className="ti">{[a.r, a.co && a.co !== a.r ? a.co : "", ownerName(a.o), `${a.nc} contacts`].filter(Boolean).join(" · ")}</div></span></div>)}
          {!shown.length && <div className="muted px-2 py-2 text-xs">Aucun compte</div>}
          {onNew && q.trim() && !exact && <div className="ppick-it font-medium text-[var(--green-dark)]" onClick={() => { setOpen(false); onNew(q.trim()); setQ(""); }}>+ Nouveau compte « {q.trim()} »</div>}
        </div>,
        document.body,
      )}
    </>
  );
}
