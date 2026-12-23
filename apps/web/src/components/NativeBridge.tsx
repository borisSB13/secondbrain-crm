"use client";
import { useEffect } from "react";

import { capPlugins, type CapPlugins } from "@/lib/capacitor";

const VERIFIER_KEY = "sb_handoff_verifier";
const b64url = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/**
 * Liaison du passage de session à cette app (style PKCE) : un secret `v` tiré ici et gardé dans le WebView, son empreinte
 * `c` donnée à /app/handoff. À l'échange, `v` accompagne le jeton : une autre app qui intercepterait io.sbrain.crm://auth
 * ne peut pas l'utiliser.
 */
async function newChallenge(): Promise<string> {
  const raw = crypto.getRandomValues(new Uint8Array(32)); const v = b64url(raw);
  localStorage.setItem(VERIFIER_KEY, v);
  return b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)));
}

/** Jeton reçu via io.sbrain.crm://auth?t=… → échange (avec le vérificateur) contre la session dans le WebView. */
function handleUrl(url: string | undefined | null, plugins: CapPlugins) {
  if (!url) return;
  let t: string | null = null;
  try { t = new URL(url).searchParams.get("t"); } catch { /* schéma non standard : on lit à la main */ t = /[?&]t=([^&]+)/.exec(url)?.[1] ?? null; }
  if (!t) return;
  const v = localStorage.getItem(VERIFIER_KEY) ?? ""; localStorage.removeItem(VERIFIER_KEY);
  plugins.Browser?.close().catch(() => {});
  window.location.href = `/api/handoff?t=${encodeURIComponent(decodeURIComponent(t))}&v=${encodeURIComponent(v)}`;
}

/**
 * Pont avec la coque Android (Capacitor) : ne fait rien dans un navigateur.
 * - les liens `data-native-browser` (connexion Google) s'ouvrent dans le navigateur système (Chrome Custom Tab) ;
 * - le retour io.sbrain.crm://auth?t=… (app déjà ouverte ou lancée par le lien) termine la connexion.
 */
export default function NativeBridge() {
  useEffect(() => {
    const plugins = capPlugins();
    if (!plugins) return;
    plugins.App?.addListener("appUrlOpen", ({ url }) => handleUrl(url, plugins));
    plugins.App?.getLaunchUrl?.().then((r) => handleUrl(r?.url, plugins)).catch(() => {});
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest<HTMLAnchorElement>("a[data-native-browser]");
      if (!a || !plugins.Browser) return;
      e.preventDefault();
      newChallenge().then((c) => { const u = new URL(a.href); u.searchParams.set("c", c); return plugins.Browser!.open({ url: u.toString() }); }).catch(() => { window.location.href = a.href; });
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
