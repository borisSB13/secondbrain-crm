import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { authBypass, openAccess } from "@/auth.config";
import { getDb } from "@/lib/db";

export const ME_COOKIE = "sb_me";
export type UserCode = "BL" | "PM";

/**
 * « moi » = l'utilisateur connecté (session Auth.js). Sans authentification (AUTH_OPEN_ACCESS, ou
 * AUTH_DEV_BYPASS en dev et tests e2e), c'est le sélecteur de l'en-tête (cookie), Boris par défaut.
 */
export async function isBypass(): Promise<boolean> { return authBypass((await headers()).get("host")); }

export async function getMe(): Promise<UserCode> {
  if (await isBypass()) {
    const c = (await cookies()).get(ME_COOKIE)?.value;
    return c === "PM" ? "PM" : "BL";
  }
  const s = await auth();
  const code = s?.user?.code;
  if (code === "BL" || code === "PM") return code;
  redirect("/connexion");
}

/** Routes API : utilisateur connecté ou null (l'appelant répond 401), sans redirection. Vérification en plus du garde `proxy.ts`. */
export async function apiUser(): Promise<UserCode | null> {
  if (await isBypass()) return getMe();
  const s = await auth(); const code = s?.user?.code;
  return code === "BL" || code === "PM" ? code : null;
}
export const unauthorized = () => Response.json({ error: "non connecté" }, { status: 401, headers: { "Cache-Control": "no-store" } });

export async function currentUser(): Promise<{ code: string; name: string; email: string; bypass: boolean; open: boolean }> {
  if (await isBypass()) {
    const code = await getMe();
    const u = await getDb().user.findUnique({ where: { code }, select: { name: true, email: true } });
    return { code, name: u?.name ?? (code === "PM" ? "Paul" : "Boris"), email: u?.email ?? "", bypass: true, open: openAccess() };
  }
  const s = await auth();
  return { code: s?.user?.code ?? "", name: s?.user?.name ?? "", email: s?.user?.email ?? "", bypass: false, open: false };
}
