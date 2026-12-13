import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig, authBypass } from "./auth.config";

const { auth } = NextAuth(authConfig);

/**
 * En-têtes de sécurité (posés sur chaque réponse) et CSP avec nonce : Next.js lit l'en-tête
 * `Content-Security-Policy` de la requête et ajoute le nonce à ses propres scripts.
 */
function csp(nonce: string): string {
  const dev = process.env.NODE_ENV !== "production";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.googleusercontent.com",
    "font-src 'self'",
    "connect-src 'self'",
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
  const policy = csp(nonce);
  const h = new Headers(req.headers); h.set("x-nonce", nonce); h.set("Content-Security-Policy", policy);
  return secure(NextResponse.next({ request: { headers: h } }), policy);
}

/**
 * Garde d'accès (brief §8) : tout est réservé aux utilisateurs connectés, sauf la page de connexion,
 * les routes Auth.js et les webhooks (signés par leur propre secret). Chaque route API et action serveur
 * revérifie la session de son côté (`apiUser` / `getMe`) : ce garde n'est pas la seule barrière.
 */
export default auth((req) => {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/api/auth") || pathname.startsWith("/api/webhooks") || pathname.startsWith("/api/gsync/") || pathname === "/connexion") return next(req);
  // Fichiers publics (logo, icônes, polices) : servis sans session, la page de connexion en a besoin.
  if (/\.(png|svg|ico|jpg|jpeg|webp|gif|css|js|woff2?|txt|webmanifest)$/i.test(pathname)) return secure(NextResponse.next());
  if (authBypass(req.headers.get("host"))) return next(req);
  if (req.auth?.user) return next(req);
  if (pathname.startsWith("/api/")) return secure(NextResponse.json({ error: "non connecté" }, { status: 401, headers: { "Cache-Control": "no-store" } }));
  const url = new URL("/connexion", req.nextUrl.origin);
  url.searchParams.set("callbackUrl", pathname + req.nextUrl.search);
  return secure(NextResponse.redirect(url));
});

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
