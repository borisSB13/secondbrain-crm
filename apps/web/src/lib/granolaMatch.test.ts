import { describe, it, expect } from "vitest";
import { externalEmails, buildIndex, matchAccount } from "./granolaMatch";

const idx = buildIndex([
  { id: "c1", email: "jean@ipsen.com", accountId: "ipsen" }, { id: "c2", email: "marie@ipsen.com", accountId: "ipsen" }, { id: "c3", email: "paul@ipsen.com", accountId: "ipsen-us" },
  { id: "c4", email: "x@sanofi.com", accountId: "sanofi" }, { id: "c5", email: "perso@gmail.com", accountId: "sanofi" }, { id: "c6", email: "nobody@acme.com", accountId: null },
]);
describe("Granola : emails et reconnaissance du compte", () => {
  it("écarte les emails internes et techniques", () => {
    expect(externalEmails(["boris@sbrain.io", "a@sub.secondbrain.ai", "room@resource.calendar.google.com", "x@zoom.us", "Jean@Ipsen.com", "jean@ipsen.com"])).toEqual(["jean@ipsen.com"]);
  });
  it("réunion interne → skip", () => { expect(matchAccount([], idx).internal).toBe(true); });
  it("email connu → compte et contact", () => { const m = matchAccount(["jean@ipsen.com"], idx); expect(m.accountId).toBe("ipsen"); expect(m.contactIds).toEqual(["c1"]); });
  it("domaine détenu à ≥ 70 % → compte ; en dessous ou domaine générique → rien", () => {
    expect(matchAccount(["inconnu@sanofi.com"], idx).accountId).toBe("sanofi"); // 1 contact sur 1
    expect(matchAccount(["inconnu@ipsen.com"], idx).why).toBe("Aucun contact ni domaine reconnu"); // 2 contacts ipsen sur 3 (66 %)
    expect(matchAccount(["autre@gmail.com"], idx).why).toBe("Aucun contact ni domaine reconnu");
  });
  it("aucun indice → à rattacher", () => { expect(matchAccount(["qqn@gmail.com"], idx).why).toBe("Aucun contact ni domaine reconnu"); });
  it("égalité → candidats ; le domaine départage", () => {
    const m = matchAccount(["jean@ipsen.com", "perso@gmail.com"], idx); expect(m.candidates).toEqual(["ipsen", "sanofi"]); expect(m.accountId).toBeUndefined();
    expect(matchAccount(["jean@ipsen.com", "x@sanofi.com"], idx).accountId).toBe("sanofi"); // +1 du domaine sanofi.com
  });
});
