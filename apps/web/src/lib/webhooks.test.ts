import { describe, it, expect } from "vitest";
import { signStandardWebhook, verifyStandardWebhook } from "./webhooks";
import { neutralize, csv } from "./csv";

const secret = "whsec_" + Buffer.from("une-cle-de-test-assez-longue-0123").toString("base64");
const now = 1_765_000_000_000; const ts = String(Math.floor(now / 1000));
const body = '{"event_type":"note.generated","note_id":"not_1d3tmYTlCICgjy"}';

describe("Webhook Granola (Standard Webhooks)", () => {
  it("accepte une signature valide, aussi parmi plusieurs", () => {
    const sig = signStandardWebhook(secret, "msg_1", ts, body);
    expect(verifyStandardWebhook(secret, "msg_1", ts, sig, body, now)).toBe(true);
    expect(verifyStandardWebhook(secret, "msg_1", ts, "v1,AAAA " + sig, body, now)).toBe(true);
  });
  it("refuse corps modifié, mauvais secret, horodatage trop vieux, en-têtes absents", () => {
    const sig = signStandardWebhook(secret, "msg_1", ts, body);
    expect(verifyStandardWebhook(secret, "msg_1", ts, sig, body + " ", now)).toBe(false);
    expect(verifyStandardWebhook("whsec_" + Buffer.from("autre").toString("base64"), "msg_1", ts, sig, body, now)).toBe(false);
    expect(verifyStandardWebhook(secret, "msg_1", ts, sig, body, now + 6 * 60_000)).toBe(false);
    expect(verifyStandardWebhook(secret, "", ts, sig, body, now)).toBe(false);
    expect(verifyStandardWebhook("", "msg_1", ts, sig, body, now)).toBe(false);
  });
});

describe("CSV : injection de formule", () => {
  it("neutralise = @ et les + - suivis de lettres, garde téléphones et nombres négatifs", () => {
    expect(neutralize("=HYPERLINK(\"http://x\")")).toBe("'=HYPERLINK(\"http://x\")");
    expect(neutralize("@SUM(1)")).toBe("'@SUM(1)");
    expect(neutralize("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(neutralize("-2+3+cmd")).toBe("'-2+3+cmd");
    expect(neutralize("+33 6 12 34 56 78")).toBe("+33 6 12 34 56 78");
    expect(neutralize("-12")).toBe("-12");
    expect(neutralize("Boris")).toBe("Boris");
  });
  it("csv() applique la neutralisation aux chaînes seulement", () => {
    expect(csv([["=1+1", -5, "a;b"]])).toBe("﻿'=1+1;-5;\"a;b\"");
  });
});
