import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig, authBypass } from "./auth.config";
import { isNativeApp } from "./lib/native";
import { LIGHT_COOKIE } from "./lib/light";

const { auth } = NextAuth(authConfig);

/**
 * En-têtes de sécurité (posés sur chaque réponse) et CSP avec nonce : Next.js lit l'en-tête
 * `Content-Security-Policy` de la requête et ajoute le nonce à ses propres scripts.
 */
function csp(nonce: string, nativeApp: boolean): string {
  const dev = process.env.NODE_ENV !== "production";
  // Dans l'app Android (coque Capacitor), le pont natif est injecté en script inline sans nonce : on autorise 'unsafe-inline'
  // (sans nonce ni strict-dynamic, sinon il serait ignoré) uniquement pour ce WebView, reconnu par son User-Agent.
  const script = nativeApp ? "script-src 'self' 'unsafe-inline'" : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`;
  return [
    "default-src 'self'",
    `${script}${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.googleusercontent.com",
    "font-src 'self'",
    "connect-src 'self'",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self' https://accounts.google.com",
    "object-src 'none'",
  ].join("; ");
}
function secure(res: NextResponse, policy?: string): NextResponse {
  if (policy) res.headers.set("Content-Security-Policy", policy);
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set("Permissions-Policy", "camera=(), geolocation=(), payment=(), usb=(), microphone=(self)");
  res.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  return res;
}
function next(req: Request): NextResponse {
  const nonce = btoa(crypto.randomUUID());
  const policy = csp(nonce, isNativeApp(req.headers.get("user-agent")));
  const h = new Headers(req.headers); h.set("x-nonce", nonce); h.set("Content-Security-Policy", policy);
  return secure(NextResponse.next({ request: { headers: h } }), policy);
}

/**
 * Garde d'accès (brief §8) : tout est réservé aux utilisateurs connectés, sauf la page de connexion,
 * les routes Auth.js et les webhooks (signés par leur propre secret). Chaque route API et action serveur
 * revérifie la session de son côté (`apiUser` / `getMe`) : ce garde n'est pas la seule barrière.
 */

/** Applique la garde d'accès à une réponse déjà construite (cookie light posé) : renvoie `res` si connecté, sinon redirige. */
function guard(req: { auth?: { user?: unknown } | null; headers: Headers; nextUrl: URL }, res: NextResponse): NextResponse {
  if (authBypass(req.headers.get("host")) || req.auth?.user) return res;
  const url = new URL("/connexion", req.nextUrl.origin); url.searchParams.set("callbackUrl", req.nextUrl.pathname + req.nextUrl.search);
  const r = secure(NextResponse.redirect(url)); r.cookies.set(LIGHT_COOKIE, "1", { path: "/", maxAge: 365 * 86400, sameSite: "lax" }); return r;
}

/** Limitation de débit des routes publiques : au plus `LIMIT` requêtes par adresse IP et par minute (mémoire de l'instance). */
const LIMIT = 60; const hits = new Map<string, { n: number; t: number }>();
function limited(req: { headers: Headers }, key: string): boolean {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "?";
  const now = Date.now(); const k = `${key}|${ip}`;
  if (hits.size > 5000) for (const [kk, v] of hits) if (now - v.t > 60_000) hits.delete(kk);
  const h = hits.get(k);
  if (!h || now - h.t > 60_000) { hits.set(k, { n: 1, t: now }); return false; }
  h.n++; return h.n > LIMIT;
}

export default auth((req) => {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/api/webhooks") || pathname.startsWith("/api/gsync/") || pathname === "/api/handoff") {
    if (limited(req, pathname.split("/")[2] ?? "")) return secure(NextResponse.json({ error: "trop de requêtes" }, { status: 429, headers: { "Retry-After": "60", "Cache-Control": "no-store" } }));
    return next(req);
  }
  if (pathname.startsWith("/api/auth") || pathname === "/connexion") return next(req);
  // Version light (app mobile) : /app/… pose le cookie sb_light, lu par la coque (barre d'onglets Chasse · Events).
  // Seules les navigations réelles posent le cookie : un préchargement RSC (onglet « Chasse » depuis Events, après /app/quitter) ne doit pas le remettre.
  const dest = req.headers.get("sec-fetch-dest");
  const navigation = (!dest || dest === "document") && !req.headers.get("next-router-prefetch") && !req.headers.get("rsc");
  if (pathname.startsWith("/app") && pathname !== "/app/quitter" && navigation && req.cookies.get(LIGHT_COOKIE)?.value !== "1") {
    const res = next(req); res.cookies.set(LIGHT_COOKIE, "1", { path: "/", maxAge: 365 * 86400, sameSite: "lax", secure: req.nextUrl.protocol === "https:" }); return guard(req, res);
  }
  // Fichiers publics (logo, icônes, polices) : servis sans session, la page de connexion en a besoin.
  // Uniquement les fichiers à la racine de /public ou sous /icons et /party : une page de l'app ne peut pas être servie sans session par son extension.
  if (/^\/(icons|party)\/[^/]+\.(png|svg|ico|jpg|jpeg|webp|gif)$/i.test(pathname) || /^\/[^/]+\.(png|svg|ico|jpg|jpeg|webp|gif|txt|webmanifest)$/i.test(pathname)) return secure(NextResponse.next());
  if (authBypass(req.headers.get("host"))) return next(req);
  if (req.auth?.user) return next(req);
  if (pathname.startsWith("/api/")) return secure(NextResponse.json({ error: "non connecté" }, { status: 401, headers: { "Cache-Control": "no-store" } }));
  const url = new URL("/connexion", req.nextUrl.origin);
  url.searchParams.set("callbackUrl", pathname + req.nextUrl.search);
  return secure(NextResponse.redirect(url));
});

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
