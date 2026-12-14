import { useSyncExternalStore } from "react";

const MQ = "(max-width: 639px)";
const subscribe = (cb: () => void) => { const m = window.matchMedia(MQ); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); };
/** true sur mobile (≤ 639 px), false au rendu serveur et avant hydratation (évite un écart d'hydratation). */
export const useMobile = () => useSyncExternalStore(subscribe, () => window.matchMedia(MQ).matches, () => false);
