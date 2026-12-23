import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Jeton de passage de session pour l'app Android : la connexion Google se fait dans le navigateur système
 * (Google refuse sa fenêtre dans un WebView), puis la page /app/handoff renvoie l'app vers
 * io.sbrain.crm://auth?t=<jeton>. Le jeton est signé (HMAC AUTH_SECRET), valable 2 minutes et à usage unique
 * (ligne app_settings supprimée à la consommation, voir `handoff.ts`).
 */
export const HANDOFF_TTL_MS = 2 * 60_000;

/**
 * Liaison à l'app (style PKCE) : avant d'ouvrir le navigateur, l'app tire un secret `v` (vérificateur) qu'elle garde,
 * et transmet son empreinte `c = sha256(v)` à /app/handoff, enregistrée avec le jeton. À l'échange, l'app fournit `v` :
 * une autre application qui aurait intercepté io.sbrain.crm://auth?t=… ne connaît pas `v` et ne peut rien en faire.
 */
export const CHALLENGE_RE = /^[\w-]{43}$/;
export function verifierMatches(challenge: string, verifier: string): boolean {
  if (!CHALLENGE_RE.test(challenge) || !/^[\w-]{20,128}$/.test(verifier)) return false;
  const want = Buffer.from(challenge), got = Buffer.from(createHash("sha256").update(verifier).digest("base64url"));
  return want.length === got.length && timingSafeEqual(want, got);
}

function sign(id: string, exp: number, secret: string): string { return createHmac("sha256", secret).update(`${id}.${exp}`).digest("base64url"); }

export function makeToken(secret: string, now = Date.now()): { id: string; token: string; exp: number } {
  const id = randomBytes(18).toString("base64url"); const exp = now + HANDOFF_TTL_MS;
  return { id, exp, token: `${id}.${exp}.${sign(id, exp, secret)}` };
}

/** Renvoie l'identifiant du jeton si la signature est bonne et qu'il n'est pas expiré, sinon null. */
export function verifyToken(token: string, secret: string, now = Date.now()): string | null {
  const [id, expS, sig] = token.split("."); const exp = Number(expS);
  if (!id || !sig || !Number.isFinite(exp) || exp < now || !/^[\w-]{20,32}$/.test(id)) return null;
  const want = Buffer.from(sign(id, exp, secret)), got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got) ? id : null;
}
