import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { authBypass } from "@/auth.config";

export const ME_COOKIE = "sb_me";
export type UserCode = "BL" | "PM";

/**
 * « moi » = l'utilisateur connecté (session Auth.js). En mode AUTH_DEV_BYPASS (dev et tests e2e,
 * jamais en production), c'est le sélecteur de l'en-tête (cookie), Boris par défaut.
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

export async function currentUser(): Promise<{ code: string; name: string; email: string; bypass: boolean }> {
  if (await isBypass()) { const code = await getMe(); return { code, name: code === "PM" ? "Paul" : "Boris", email: "", bypass: true }; }
  const s = await auth();
  return { code: s?.user?.code ?? "", name: s?.user?.name ?? "", email: s?.user?.email ?? "", bypass: false };
}
