import "server-only";
import { getDb } from "@/lib/db";
import { makeToken, verifyToken, verifierMatches } from "./handoffToken";

const KEY = (id: string) => `handoff:${id}`;
function secret(): string { const s = (process.env.AUTH_SECRET ?? "").trim(); if (!s) throw new Error("AUTH_SECRET manquant"); return s; }

/** Crée un jeton à usage unique pour l'utilisateur `code`, lié à l'empreinte `challenge` fournie par l'app (ligne app_settings supprimée à la consommation). */
export async function createHandoff(code: string, challenge: string): Promise<string> {
  const { id, token } = makeToken(secret());
  await getDb().appSetting.create({ data: { key: KEY(id), value: { code, challenge, at: new Date().toISOString() } } });
  return token;
}

/**
 * Consomme le jeton : renvoie le code utilisateur une seule fois, null si invalide, expiré, déjà utilisé,
 * ou si `verifier` ne correspond pas à l'empreinte enregistrée (jeton intercepté par une autre application).
 */
export async function consumeHandoff(token: string, verifier: string): Promise<string | null> {
  const id = verifyToken(token, secret()); if (!id) return null;
  const db = getDb();
  const row = await db.appSetting.findUnique({ where: { key: KEY(id) } });
  const v = row?.value as { code?: string; challenge?: string } | null;
  if (!v?.code) return null;
  const { count } = await db.appSetting.deleteMany({ where: { key: KEY(id) } }); // deux requêtes simultanées : une seule gagne
  if (count !== 1) return null;
  return verifierMatches(v.challenge ?? "", verifier) ? v.code : null; // le jeton est consommé même si le vérificateur est faux
}

/** Ménage des jetons jamais consommés (plus vieux que 10 min). */
export async function purgeHandoffs(): Promise<void> {
  const db = getDb(); const old = Date.now() - 10 * 60_000;
  const rows = await db.appSetting.findMany({ where: { key: { startsWith: "handoff:" } }, select: { key: true, value: true } });
  const stale = rows.filter((r) => Date.parse((r.value as { at?: string })?.at ?? "") < old).map((r) => r.key);
  if (stale.length) await db.appSetting.deleteMany({ where: { key: { in: stale } } });
}
