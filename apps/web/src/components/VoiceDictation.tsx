"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { capPlugins, type SpeechRecognitionPlugin } from "@/lib/capacitor";

type Rec = { lang: string; continuous: boolean; interimResults: boolean; start: () => void; stop: () => void; onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
type RecCtor = new () => Rec;
function ctor(): RecCtor | null { if (typeof window === "undefined") return null; const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor }; return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null; }
/** Dans l'app Android, le WebView n'a pas de reconnaissance vocale : on passe par le plugin natif (SpeechRecognizer). */
function nativeSR(): SpeechRecognitionPlugin | null { return capPlugins()?.SpeechRecognition ?? null; }

/**
 * Dictée vocale (fr-FR) : le texte final est ajouté via onText, le texte provisoire est affiché à côté du micro.
 * Navigateur : reconnaissance vocale du navigateur (Chrome / Edge / Safari iOS). App Android : plugin natif.
 * Sinon bouton désactivé.
 */
export default function VoiceDictation({ onText, onInterim, disabled }: { onText: (t: string, first: boolean) => void; onInterim?: (t: string) => void; disabled?: boolean }) {
  const [rec, setRec] = useState(false);
  const [err, setErr] = useState("");
  const stopRef = useRef<(() => void) | null>(null);
  const want = useRef(false);
  const first = useRef(true); // première phrase de la session de dictée (nouveau paragraphe)
  const emit = (t: string) => { onText(t, first.current); first.current = false; };
  // faux côté serveur (pas de micro), évalué dans le navigateur après hydratation
  const supported = useSyncExternalStore(() => () => {}, () => !!nativeSR() || !!ctor(), () => false);
  const stop = () => { want.current = false; stopRef.current?.(); stopRef.current = null; setRec(false); onInterim?.(""); };

  const startWeb = () => {
    const C = ctor(); if (!C) return;
    const x = new C(); x.lang = "fr-FR"; x.continuous = true; x.interimResults = true;
    x.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) { const res = e.results[i]; const t = res[0].transcript; if (res.isFinal) emit(t.trim()); else interim += t; }
      onInterim?.(interim);
    };
    x.onerror = (e) => { if (e.error === "not-allowed") { setErr("Micro refusé par le navigateur"); want.current = false; setRec(false); } else if (e.error !== "no-speech" && e.error !== "aborted") setErr(`Dictée : ${e.error}`); };
    // Chrome coupe la reconnaissance après quelques secondes de silence : on relance tant que l'utilisateur n'a pas arrêté.
    x.onend = () => { if (want.current) { try { x.start(); } catch { setRec(false); } } else setRec(false); };
    stopRef.current = () => x.stop(); want.current = true; first.current = true; setErr(""); x.start(); setRec(true);
  };

  /**
   * Android : le SpeechRecognizer s'arrête à chaque fin de phrase (ou sur erreur, sans évènement). On relance tant que
   * la dictée est active : à « stopped », on attend le résultat final (≤ 1,5 s) puis on repart ; un sondage toutes les
   * secondes rattrape les arrêts silencieux (erreur, délai sans parole).
   */
  const startNative = async (sr: SpeechRecognitionPlugin) => {
    setErr("");
    let perm = "denied";
    try { perm = (await sr.requestPermissions()).speechRecognition; } catch { /* plugin indisponible */ }
    if (perm !== "granted") { setErr("Micro refusé : autorisez le micro dans les réglages Android de l'app"); return; }
    want.current = true; first.current = true; setRec(true);
    let partial = "", settle: number | null = null, starting = false, dead = false;
    const commit = () => { const t = partial.trim(); partial = ""; onInterim?.(""); if (t) emit(t); };
    const listen = async () => {
      if (dead || !want.current) return;
      starting = true;
      try { await sr.start({ language: "fr-FR", maxResults: 1, partialResults: true, popup: false }); } catch (e) { if (want.current) setErr(`Dictée : ${e instanceof Error ? e.message : String(e)}`); }
      starting = false;
    };
    const next = () => { if (settle) { window.clearTimeout(settle); settle = null; } commit(); void listen(); };
    const h1 = await sr.addListener("partialResults", ({ matches }) => { const t = matches?.[0] ?? ""; if (!t) return; partial = t; if (settle) next(); else onInterim?.(t); });
    const h2 = await sr.addListener("listeningState", ({ status }) => { if (status === "stopped" && !settle && !dead) settle = window.setTimeout(next, 1500); });
    const poll = window.setInterval(async () => {
      if (dead || starting || settle) return;
      const { listening } = await sr.isListening().catch(() => ({ listening: true }));
      if (!listening && !settle && !starting && !dead) settle = window.setTimeout(next, 300);
    }, 1000);
    stopRef.current = () => {
      dead = true; window.clearInterval(poll); if (settle) window.clearTimeout(settle); commit();
      sr.stop().catch(() => {}); h1.remove().catch(() => {}); h2.remove().catch(() => {});
    };
    void listen();
  };

  const start = () => { const sr = nativeSR(); if (sr) void startNative(sr); else startWeb(); };
  useEffect(() => () => { want.current = false; stopRef.current?.(); }, []);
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
