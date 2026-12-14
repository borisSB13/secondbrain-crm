"use client";
import { useEffect } from "react";

/** Enregistre le service worker (version light) : rend le site installable et affiche la page hors ligne sans réseau. */
export default function PwaRegister() {
  useEffect(() => { if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {}); }, []);
  return null;
}
