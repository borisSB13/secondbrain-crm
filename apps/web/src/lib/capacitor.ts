/**
 * Accès aux plugins natifs de la coque Android (Capacitor) depuis la page web : le pont est injecté par le WebView
 * (`window.Capacitor`), rien n'existe dans un navigateur classique. Types réduits aux méthodes utilisées.
 */
export type ListenerHandle = { remove: () => Promise<void> };
export type SpeechRecognitionPlugin = {
  available: () => Promise<{ available: boolean }>;
  requestPermissions: () => Promise<{ speechRecognition: "granted" | "denied" | "prompt" | "prompt-with-rationale" }>;
  start: (o: { language?: string; maxResults?: number; partialResults?: boolean; popup?: boolean }) => Promise<unknown>;
  stop: () => Promise<void>;
  isListening: () => Promise<{ listening: boolean }>;
  addListener: ((ev: "partialResults", cb: (d: { matches: string[] }) => void) => Promise<ListenerHandle>) & ((ev: "listeningState", cb: (d: { status: "started" | "stopped" }) => void) => Promise<ListenerHandle>);
};
export type CapPlugins = {
  App?: { addListener: (ev: string, cb: (d: { url: string }) => void) => unknown; getLaunchUrl?: () => Promise<{ url?: string } | null> };
  Browser?: { open: (o: { url: string }) => Promise<void>; close: () => Promise<void> };
  /** Sur Android, `url` est un nom de package (ex. ai.granola). */
  AppLauncher?: { canOpenUrl: (o: { url: string }) => Promise<{ value: boolean }>; openUrl: (o: { url: string }) => Promise<{ completed: boolean }> };
  SpeechRecognition?: SpeechRecognitionPlugin;
};
declare global { interface Window { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: CapPlugins } } }

/** Les plugins natifs, ou null hors de l'app Android. */
export function capPlugins(): CapPlugins | null {
  if (typeof window === "undefined") return null;
  const cap = window.Capacitor;
  return cap?.isNativePlatform?.() && cap.Plugins ? cap.Plugins : null;
}

/** Package Android de l'application Granola (Play Store). */
export const GRANOLA_PACKAGE = "ai.granola";
