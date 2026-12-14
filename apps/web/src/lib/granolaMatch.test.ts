import { describe, expect, it } from "vitest";
import { chooseAwaiting } from "./granolaMatch";

describe("chooseAwaiting", () => {
  const a = { id: "a", accountId: "A", at: "2026-12-13T10:00:00Z", emails: ["x@acme.com"] };
  const b = { id: "b", accountId: "B", at: "2026-12-13T11:00:00Z", emails: ["y@globex.com"] };
  it("préfère la note dont un participant est invité à la réunion", () => {
    expect(chooseAwaiting([a, b], ["X@acme.com", "me@sbrain.io"])?.id).toBe("a");
  });
  it("sinon la plus récente ; null sans candidate", () => {
    expect(chooseAwaiting([a, b], ["z@other.com"])?.id).toBe("b");
    expect(chooseAwaiting([], ["z@other.com"])).toBeNull();
  });
});
