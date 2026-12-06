import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Chiffrement AES-256-GCM des tokens par utilisateur (brief §7) : clé de 32 octets en base64
 * dans TOKEN_ENCRYPTION_KEY (référence Key Vault en prod). En dev sans clé, une clé dérivée
 * d'AUTH_SECRET est utilisée ; en prod la clé est obligatoire.
 */
function key(): Buffer {
  const raw = (process.env.TOKEN_ENCRYPTION_KEY ?? "").trim();
  if (raw) {
    const k = Buffer.from(raw, "base64");
    if (k.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY doit faire 32 octets en base64.");
    return k;
  }
  if (process.env.NODE_ENV === "production") throw new Error("TOKEN_ENCRYPTION_KEY manquante.");
  return createHash("sha256").update("dev:" + (process.env.AUTH_SECRET ?? "sbcrm-dev")).digest();
}

/** → "v1.<iv>.<tag>.<données>" en base64url. */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

export function decryptSecret(enc: string): string {
  const [v, iv, tag, data] = enc.split(".");
  if (v !== "v1" || !iv || !tag || !data) throw new Error("Secret chiffré illisible.");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
}
