import { describe, it, expect } from "vitest";
import { makeToken, verifyToken, HANDOFF_TTL_MS } from "./handoffToken";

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
