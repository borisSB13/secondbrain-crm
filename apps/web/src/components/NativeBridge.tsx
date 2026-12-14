"use client";
import { useEffect } from "react";

type CapPlugins = {
  App?: { addListener: (ev: string, cb: (d: { url: string }) => void) => unknown; getLaunchUrl?: () => Promise<{ url?: string } | null> };
  Browser?: { open: (o: { url: string }) => Promise<void>; close: () => Promise<void> };
};
declare global { interface Window { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: CapPlugins } } }

/** Jeton reçu via io.sbrain.crm://auth?t=… → échange contre la session dans le WebView. */
function handleUrl(url: string | undefined | null, plugins: CapPlugins) {
  if (!url) return;
  let t: string | null = null;
  try { t = new URL(url).searchParams.get("t"); } catch { /* schéma non standard : on lit à la main */ t = /[?&]t=([^&]+)/.exec(url)?.[1] ?? null; }
  if (!t) return;
  plugins.Browser?.close().catch(() => {});
  window.location.href = `/api/handoff?t=${encodeURIComponent(decodeURIComponent(t))}`;
}

/**
 * Pont avec la coque Android (Capacitor) : ne fait rien dans un navigateur.
 * - les liens `data-native-browser` (connexion Google) s'ouvrent dans le navigateur système (Chrome Custom Tab) ;
 * - le retour io.sbrain.crm://auth?t=… (app déjà ouverte ou lancée par le lien) termine la connexion.
 */
export default function NativeBridge() {
  useEffect(() => {
    const cap = window.Capacitor; const plugins = cap?.Plugins;
    if (!cap?.isNativePlatform?.() || !plugins) return;
    plugins.App?.addListener("appUrlOpen", ({ url }) => handleUrl(url, plugins));
    plugins.App?.getLaunchUrl?.().then((r) => handleUrl(r?.url, plugins)).catch(() => {});
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest<HTMLAnchorElement>("a[data-native-browser]");
      if (!a || !plugins.Browser) return;
      e.preventDefault(); plugins.Browser.open({ url: a.href }).catch(() => { window.location.href = a.href; });
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
