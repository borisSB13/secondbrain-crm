import "server-only";
import { decryptSecret } from "./crypto";

export class GoogleError extends Error { constructor(msg: string, public code: "noToken" | "revoked" | "http" | "network") { super(msg); } }

const cache = new Map<string, { token: string; exp: number }>();

/** Jeton d'accès Google à partir du refresh token chiffré d'une personne (mis en cache jusqu'à expiration). */
export async function googleAccessToken(userCode: string, refreshTokenEnc: string | null): Promise<string> {
  if (!refreshTokenEnc) throw new GoogleError("Google non connecté : connecte-toi avec Google depuis Mon profil.", "noToken");
  const hit = cache.get(userCode); if (hit && hit.exp > Date.now() + 60_000) return hit.token;
  const id = (process.env.AUTH_GOOGLE_ID ?? "").trim(), secret = (process.env.AUTH_GOOGLE_SECRET ?? "").trim();
  if (!id || !secret || id === "none" || id === "-") throw new GoogleError("Authentification Google non configurée (AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET).", "noToken");
  const body = new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: decryptSecret(refreshTokenEnc), grant_type: "refresh_token" });
  let res: Response;
  try { res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body, signal: AbortSignal.timeout(15_000), cache: "no-store" }); }
  catch { throw new GoogleError("Google injoignable", "network"); }
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !j.access_token) {
    if (j.error === "invalid_grant") throw new GoogleError("Jeton Google expiré ou révoqué : déconnecte-toi puis reconnecte-toi avec Google (Mon profil).", "revoked");
    throw new GoogleError(`Google : ${j.error ?? res.status}`, "http");
  }
  cache.set(userCode, { token: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 });
  return j.access_token;
}

/** GET JSON sur une API Google avec le jeton d'accès (401 → jeton invalidé du cache). */
export async function googleGet<T>(userCode: string, token: string, url: string): Promise<T> {
  let res: Response;
  try { res = await fetch(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000), cache: "no-store" }); }
  catch { throw new GoogleError("Google injoignable", "network"); }
  if (res.status === 401) { cache.delete(userCode); throw new GoogleError("Jeton Google refusé : reconnecte-toi avec Google (Mon profil).", "revoked"); }
  if (res.status === 403) throw new GoogleError("Accès Gmail refusé : reconnecte-toi avec Google en acceptant « Gmail (lecture) ».", "http");
  if (!res.ok) throw new GoogleError(`Google : HTTP ${res.status}`, "http");
  return (await res.json()) as T;
}

/** Appel JSON générique (GET / POST / PUT) sur une API Google avec le jeton d'accès ; 401 → jeton invalidé du cache. */
export async function googleJson<T = unknown>(userCode: string, token: string, url: string, method: "GET" | "POST" | "PUT", body?: unknown): Promise<T> {
  let res: Response;
  try { res = await fetch(url, { method, headers: { authorization: `Bearer ${token}`, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20_000), cache: "no-store" }); }
  catch { throw new GoogleError("Google injoignable", "network"); }
  if (res.status === 401) { cache.delete(userCode); throw new GoogleError("Jeton Google refusé : reconnecte-toi avec Google (Mon profil).", "revoked"); }
  if (!res.ok) { const txt = await res.text().catch(() => ""); throw new GoogleError(`Google : HTTP ${res.status}${txt ? " " + txt.slice(0, 120) : ""}`, "http"); }
  return (res.status === 204 ? {} : await res.json()) as T;
}
