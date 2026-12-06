import { describe, expect, it } from "vitest";
import { encryptSecret, decryptSecret } from "./crypto";

describe("chiffrement des tokens (AES-256-GCM)", () => {
  it("aller-retour avec une clé de 32 octets, IV différent à chaque fois", () => {
    process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
    const a = encryptSecret("grn_secret_123"), b = encryptSecret("grn_secret_123");
    expect(a).not.toBe(b); expect(a.startsWith("v1.")).toBe(true);
    expect(decryptSecret(a)).toBe("grn_secret_123"); expect(decryptSecret(b)).toBe("grn_secret_123");
  });
  it("refuse une clé de mauvaise taille et un texte altéré", () => {
    process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(16, 1).toString("base64");
    expect(() => encryptSecret("x")).toThrow(/32 octets/);
    process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
    const enc = encryptSecret("x");
    expect(() => decryptSecret(enc.slice(0, -2) + "zz")).toThrow();
    expect(() => decryptSecret("n'importe quoi")).toThrow(/illisible/);
  });
});
