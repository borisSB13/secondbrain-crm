"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { ME_COOKIE } from "@/lib/me";

export async function setMe(code: string) {
  (await cookies()).set(ME_COOKIE, code === "PM" ? "PM" : "BL", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
}
