import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Vérification « Standard Webhooks » (Granola) : HMAC-SHA256 de `${id}.${timestamp}.${corps}` avec le secret
 * `whsec_<base64>`, en-tête `webhook-signature` = « v1,<base64> » (plusieurs signatures séparées par des espaces),
 * horodatage rejeté au-delà de 5 minutes. Comparaison en temps constant.
 */
export function verifyStandardWebhook(secret: string, id: string, ts: string, sig: string, body: string, now = Date.now()): boolean {
  if (!secret || !id || !ts || !sig) return false;
  const age = Math.abs(now / 1000 - Number(ts)); if (!Number.isFinite(age) || age > 5 * 60) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64"); if (!key.length) return false;
  const expected = createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest();
  for (const part of sig.split(" ")) {
    const [v, b64] = part.split(","); if (v !== "v1" || !b64) continue;
    const given = Buffer.from(b64, "base64");
    if (given.length === expected.length && timingSafeEqual(given, expected)) return true;
  }
  return false;
}

/** Signature d'un corps (tests et outils). */
export function signStandardWebhook(secret: string, id: string, ts: string, body: string): string {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  return "v1," + createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest("base64");
}
