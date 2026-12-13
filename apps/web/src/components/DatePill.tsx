"use client";
import CalendarIcon from "@/components/CalendarIcon";
import { useEffect, useRef, useState } from "react";

/**
 * Pastille de date (rappel cold call) : au clic, ouvre le calendrier natif du navigateur (showPicker) et affiche le champ
 * pour saisir la date au clavier. Vide → « Choisir une date ».
 */
export default function DatePill({ value, cls, text, title, label, onChange }: { value: string; cls?: string; text: string; title?: string; label: string; onChange: (v: string) => void }) {
  const [edit, setEdit] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!edit) return;
    const el = ref.current; if (!el) return;
    el.focus();
    try { (el as HTMLInputElement & { showPicker?: () => void }).showPicker?.(); } catch { /* navigateur sans showPicker : saisie manuelle */ }
  }, [edit]);
  if (edit) {
    return (
      <input ref={ref} type="date" className="input w-[150px] py-1 text-[12px]" aria-label={label} defaultValue={value}
        onChange={(e) => { if (e.target.value) { onChange(e.target.value); setEdit(false); } }}
        onBlur={(e) => { if (e.target.value && e.target.value !== value) onChange(e.target.value); setEdit(false); }}
        onKeyDown={(e) => { if (e.key === "Escape") setEdit(false); if (e.key === "Enter") { const v = (e.target as HTMLInputElement).value; if (v) onChange(v); setEdit(false); } }} />
    );
  }
  return <button type="button" className={`datepill ${cls ?? ""}`} title={title} aria-label={label} onClick={() => setEdit(true)}><CalendarIcon /> {text}</button>;
}
