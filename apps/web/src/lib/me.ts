import "server-only";
import { cookies } from "next/headers";

export const ME_COOKIE = "sb_me";
export type UserCode = "BL" | "PM";

/** « moi » = Boris ou Paul, choisi dans l'en-tête (cookie), BL par défaut. Remplacé par la session Auth.js à l'étape (e). */
export async function getMe(): Promise<UserCode> {
  const c = (await cookies()).get(ME_COOKIE)?.value;
  return c === "PM" ? "PM" : "BL";
}
