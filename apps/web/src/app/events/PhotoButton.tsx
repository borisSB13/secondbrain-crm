"use client";
import { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { EvPerson } from "@/lib/queries/events";
import { savePhoto } from "@/app/actions/events";
import { initialsOf } from "@/lib/eventStats";

/** Réduit une image en vignette carrée 160 px JPEG (evPhSave de crm.html). */
export function toThumb(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => { URL.revokeObjectURL(url); const S = 160, cv = document.createElement("canvas"); cv.width = S; cv.height = S; const g = cv.getContext("2d")!; const m = Math.min(img.width, img.height), sx = (img.width - m) / 2, sy = Math.max(0, (img.height - m) / 2 - m * 0.08); g.drawImage(img, sx, sy, m, m, 0, 0, S, S); res(cv.toDataURL("image/jpeg", 0.82)); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("Image illisible")); }; img.src = url;
  });
}

/** Vignette d'un participant (ou initiales pour ajouter une photo). */
export default function PhotoButton({ p, eventId, size = "h-8 w-8" }: { p: Pick<EvPerson, "id" | "fn" | "ln" | "photo">; eventId: string; size?: string }) {
  const router = useRouter(); const [pending, start] = useTransition(); const inp = useRef<HTMLInputElement>(null);
  const pick = () => inp.current?.click();
  const onFile = (f: File | undefined) => { if (!f) return; start(async () => { try { const d = await toThumb(f); await savePhoto(p.id, eventId, d); router.refresh(); } catch (e) { alert((e as Error).message); } }); };
  return <>
    <input ref={inp} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFile(e.target.files?.[0])} />
    {p.photo ? <img src={p.photo} alt={`${p.fn} ${p.ln}`} className={`${size} shrink-0 cursor-pointer rounded-full object-cover`} title="Remplacer la photo" onClick={pick} />
      : <button type="button" className={`${size} shrink-0 rounded-full bg-zinc-200 text-xs font-semibold text-zinc-600 hover:bg-zinc-300`} disabled={pending} onClick={pick} title="Ajouter une photo" aria-label={`Ajouter une photo de ${p.fn} ${p.ln}`}>{initialsOf(p)}</button>}
  </>;
}
