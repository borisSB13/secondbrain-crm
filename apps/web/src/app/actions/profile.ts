"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { getMe } from "@/lib/me";
import { encryptSecret } from "@/lib/crypto";

export type ActionResult = { ok: true } | { ok: false; error: string };

/** Mon profil → Granola : enregistre (chiffrée) ou retire la clé personnelle `grn_…` (brief §7.3). */
export async function saveGranolaKey(prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const me = await getMe();
  const key = String(fd.get("key") ?? "").trim();
  const remove = fd.get("remove") === "1";
  if (!remove && !/^grn_[A-Za-z0-9_-]{8,}$/.test(key)) return { ok: false, error: "La clé doit commencer par grn_ (Settings → Connectors → API keys dans Granola)." };
  await getDb().user.update({ where: { code: me }, data: { granolaApiKeyEnc: remove ? null : encryptSecret(key) } });
  revalidatePath("/profil");
  return { ok: true };
}

/** Oublie le refresh token Google stocké (l'utilisateur devra se reconnecter pour les exports et le scan Gmail). */
export async function forgetGoogleToken(): Promise<ActionResult> {
  const me = await getMe();
  await getDb().user.update({ where: { code: me }, data: { googleRefreshTokenEnc: null, googleScope: "", googleConnectedAt: null } });
  revalidatePath("/profil");
  return { ok: true };
}
