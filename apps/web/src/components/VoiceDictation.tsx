"use client";
import { useEffect, useRef, useState } from "react";

type Rec = { lang: string; continuous: boolean; interimResults: boolean; start: () => void; stop: () => void; onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
type RecCtor = new () => Rec;
function ctor(): RecCtor | null { if (typeof window === "undefined") return null; const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor }; return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null; }

/**
 * Dictée vocale (reconnaissance vocale du navigateur, fr-FR) : le texte final est ajouté via onText,
 * le texte provisoire est affiché à côté du micro. Chrome / Edge / Safari iOS ; sinon bouton désactivé.
 */
export default function VoiceDictation({ onText, onInterim, disabled }: { onText: (t: string) => void; onInterim?: (t: string) => void; disabled?: boolean }) {
  const [supported, setSupported] = useState(false);
  const [rec, setRec] = useState(false);
  const [err, setErr] = useState("");
  const r = useRef<Rec | null>(null);
  const want = useRef(false);
  useEffect(() => { setSupported(!!ctor()); }, []);
  const stop = () => { want.current = false; r.current?.stop(); setRec(false); onInterim?.(""); };
  const start = () => {
    const C = ctor(); if (!C) return;
    const x = new C(); x.lang = "fr-FR"; x.continuous = true; x.interimResults = true;
    x.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) { const res = e.results[i]; const t = res[0].transcript; if (res.isFinal) onText(t.trim()); else interim += t; }
      onInterim?.(interim);
    };
    x.onerror = (e) => { if (e.error === "not-allowed") { setErr("Micro refusé par le navigateur"); want.current = false; setRec(false); } else if (e.error !== "no-speech" && e.error !== "aborted") setErr(`Dictée : ${e.error}`); };
    // Chrome coupe la reconnaissance après quelques secondes de silence : on relance tant que l'utilisateur n'a pas arrêté.
    x.onend = () => { if (want.current) { try { x.start(); } catch { setRec(false); } } else setRec(false); };
    r.current = x; want.current = true; setErr(""); x.start(); setRec(true);
  };
  useEffect(() => () => { want.current = false; r.current?.stop(); }, []);
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" className={`micbtn ${rec ? "rec" : ""}`} disabled={disabled || !supported} aria-pressed={rec} onClick={rec ? stop : start}
        title={supported ? (rec ? "Arrêter la dictée" : "Dicter la note à la voix") : "Dictée vocale non disponible dans ce navigateur (Chrome, Edge ou Safari)"}>
        {rec ? <><span className="inline-block h-2 w-2 animate-pulse rounded-full bg-[var(--red)]" /> Arrêter</> : "🎙 Dicter"}
      </button>
      {err && <span className="text-xs text-[var(--red)]">{err}</span>}
    </span>
  );
}
