import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { makeToken, verifyToken, verifierMatches, HANDOFF_TTL_MS } from "./handoffToken";

describe("jeton de passage de session (app Android)", () => {
  it("signe et vérifie", () => {
    const { id, token } = makeToken("s3cret", 1_000_000);
    expect(verifyToken(token, "s3cret", 1_000_000 + 1000)).toBe(id);
  });
  it("refuse une autre clé, une altération ou l'expiration", () => {
    const { token } = makeToken("s3cret", 1_000_000);
    expect(verifyToken(token, "autre", 1_000_000)).toBeNull();
    expect(verifyToken(token.slice(0, -2) + "zz", "s3cret", 1_000_000)).toBeNull();
    expect(verifyToken(token.replace(/^[^.]+/, "x".repeat(24)), "s3cret", 1_000_000)).toBeNull();
    expect(verifyToken(token, "s3cret", 1_000_000 + HANDOFF_TTL_MS + 1)).toBeNull();
    expect(verifyToken("", "s3cret")).toBeNull();
  });
});

describe("vérificateur de passage de session", () => { it("empreinte sha256 base64url ; refus d'une autre valeur ou d'un format inattendu", () => {
  const v = "a".repeat(43); const c = createHash("sha256").update(v).digest("base64url");
  expect(verifierMatches(c, v)).toBe(true);
  expect(verifierMatches(c, "b".repeat(43))).toBe(false);
  expect(verifierMatches("", v)).toBe(false);
  expect(verifierMatches(c, "")).toBe(false);
  expect(verifierMatches(c.slice(1), v)).toBe(false);
}); });
