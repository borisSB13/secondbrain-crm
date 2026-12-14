"use client";
import { useEffect } from "react";

/** Ouvre l'app Android via son schéma (io.sbrain.crm://auth?t=…) dès l'affichage, et propose un bouton si le navigateur attend un geste. */
export default function HandoffReturn({ url }: { url: string }) {
  useEffect(() => { const t = setTimeout(() => { window.location.href = url; }, 300); return () => clearTimeout(t); }, [url]);
  return <a href={url} className="btn-primary mt-5 inline-flex w-full justify-center py-3 text-[15px]">Ouvrir SecondBrain</a>;
}
