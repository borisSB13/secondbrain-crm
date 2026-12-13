"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { ME_COOKIE } from "@/lib/me";
import { isBypass } from "@/lib/me";
import { signOut } from "@/auth";

/** Sélecteur « moi = » : seulement en mode sans authentification (dev / tests). */
export async function setMe(code: string) {
  if (!(await isBypass())) return;
  (await cookies()).set(ME_COOKIE, code === "PM" ? "PM" : "BL", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true });
  revalidatePath("/", "layout");
}

export async function logout() {
  await signOut({ redirectTo: "/connexion" });
}
