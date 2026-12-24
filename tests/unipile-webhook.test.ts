import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import { verifyWebhook } from "../apps/web/src/lib/outreach/unipile";

describe("webhook Unipile : secret partagé ou signature", () => {
  it("accepte l'en-tête X-Webhook-Secret, la signature hex ou base64, refuse le reste", () => {
    const body = '{"event":"message.new"}'; const secret = "s3cret-long";
    expect(verifyWebhook(body, null, secret, "s3cret-long")).toBe(true);
    expect(verifyWebhook(body, null, secret, "autre")).toBe(false);
    expect(verifyWebhook(body, createHmac("sha256", secret).update(body).digest("hex"), secret)).toBe(true);
    expect(verifyWebhook(body, "sha256=" + createHmac("sha256", secret).update(body).digest("base64"), secret)).toBe(true);
    expect(verifyWebhook(body, "deadbeef", secret)).toBe(false);
    expect(verifyWebhook(body, null, "", "x")).toBe(false);
  });
});
