import { NextResponse } from "next/server";
import { encode } from "@auth/core/jwt";
import { getDb } from "@/lib/db";
import { consumeHandoff } from "@/lib/handoff";
import { LIGHT_COOKIE } from "@/lib/light";

export const dynamic = "force-dynamic";

/**
 * Fin du passage de session (app Android) : le jeton à usage unique, reçu via io.sbrain.crm://auth?t=…,
 * est échangé contre un cookie de session Auth.js posé dans le WebView, puis l'app s'ouvre sur Chasse.
 */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams; const t = sp.get("t") ?? "", v = sp.get("v") ?? "";
  const code = t && v ? await consumeHandoff(t, v) : null;
  if (!code) return new NextResponse("Lien de connexion invalide ou expiré : recommence la connexion depuis l'app.", { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  const user = await getDb().user.findUnique({ where: { code }, select: { id: true, name: true, email: true } });
  if (!user) return new NextResponse("Utilisateur inconnu.", { status: 400 });
  const https = new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
  const cookieName = https ? "__Secure-authjs.session-token" : "authjs.session-token"; // noms par défaut d'Auth.js v5
  const maxAge = 30 * 24 * 3600;
  const jwt = await encode({ secret: (process.env.AUTH_SECRET ?? "").trim(), salt: cookieName, maxAge, token: { sub: user.id, name: user.name, email: user.email, picture: null, code } });
  const res = new NextResponse(null, { status: 307, headers: { Location: "/app/chasse", "Cache-Control": "no-store" } });
  res.cookies.set(cookieName, jwt, { httpOnly: true, sameSite: "lax", path: "/", secure: https, maxAge });
  res.cookies.set(LIGHT_COOKIE, "1", { path: "/", maxAge: 365 * 86400, sameSite: "lax", secure: https });
  return res;
}
