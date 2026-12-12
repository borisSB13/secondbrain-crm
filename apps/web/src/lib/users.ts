import "server-only";
import { getDb } from "@/lib/db";

/**
 * Correspondance code utilisateur → email, pour une base vide (premier déploiement, avant l'import) :
 * SBCRM_USERS="BL=<email>,PM=<email>". Ensuite, la table `users` fait foi.
 */
export function userEmailsFromEnv(): Record<string, string> {
  return Object.fromEntries((process.env.SBCRM_USERS ?? "").split(",").map((p) => p.trim()).filter(Boolean).map((p) => { const [code, email] = p.split("="); return [code.trim().toUpperCase(), (email ?? "").trim().toLowerCase()]; }).filter(([c, e]) => c && e));
}

export function codeForEmail(email: string): string | null {
  const e = email.toLowerCase();
  for (const [code, mail] of Object.entries(userEmailsFromEnv())) if (mail === e) return code;
  return null;
}

/**
 * Base vide (premier déploiement, avant l'import) : crée les utilisateurs de SBCRM_USERS avec le même id
 * que l'import (user_<code>), pour que l'app soit utilisable sans connexion Google (AUTH_OPEN_ACCESS).
 */
export async function ensureUsersFromEnv(): Promise<number> {
  const db = getDb();
  if (await db.user.count()) return 0;
  const NAMES: Record<string, string> = { BL: "Boris", PM: "Paul" };
  let n = 0;
  for (const [code, email] of Object.entries(userEmailsFromEnv())) {
    await db.user.upsert({ where: { code }, create: { id: `user_${code.toLowerCase()}`, code, name: NAMES[code] ?? code, email }, update: {} });
    n++;
  }
  return n;
}
