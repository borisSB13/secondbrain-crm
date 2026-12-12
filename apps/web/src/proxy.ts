import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig, authBypass } from "./auth.config";

const { auth } = NextAuth(authConfig);

/**
 * Garde d'accès (brief §8) : tout est réservé aux utilisateurs connectés, sauf la page de connexion,
 * les routes Auth.js et les webhooks (signés par leur propre secret).
 */
export default auth((req) => {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/api/auth") || pathname.startsWith("/api/webhooks") || pathname.startsWith("/api/gsync/") || pathname === "/connexion") return NextResponse.next();
  // Fichiers publics (logo, icônes, polices) : servis sans session, la page de connexion en a besoin.
  if (/\.(png|svg|ico|jpg|jpeg|webp|gif|css|js|woff2?|txt|webmanifest)$/i.test(pathname)) return NextResponse.next();
  if (authBypass(req.headers.get("host"))) return NextResponse.next();
  if (req.auth?.user) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "non connecté" }, { status: 401 });
  const url = new URL("/connexion", req.nextUrl.origin);
  url.searchParams.set("callbackUrl", pathname + req.nextUrl.search);
  return NextResponse.redirect(url);
});

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
