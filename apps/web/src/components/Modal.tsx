"use client";
import { useEffect, type ReactNode } from "react";

/** Pop-up générique : voile + boîte centrée, fermeture par Échap, clic sur le voile ou ✕. */
export default function Modal({ label, title, sub, onClose, children, width = "max-w-lg", footer, className = "" }: { label: string; title?: ReactNode; sub?: ReactNode; onClose: () => void; children: ReactNode; width?: string; footer?: ReactNode; className?: string }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    document.addEventListener("keydown", key, true);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", key, true); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${width} ${className}`} role="dialog" aria-modal="true" aria-label={label}>
        {(title || sub) && (
          <header className="modal-head">
            <div className="min-w-0 flex-1">{title && <h2>{title}</h2>}{sub && <div className="sub">{sub}</div>}</div>
            <button type="button" className="xclose" onClick={onClose} aria-label="Fermer la fenêtre">×</button>
          </header>
        )}
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}
