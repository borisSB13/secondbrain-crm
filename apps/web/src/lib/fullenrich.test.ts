import { describe, expect, it } from "vitest";
import { fePick, companyDomain, type FeResult } from "./fullenrich";

const res = (ci: NonNullable<FeResult["data"]>[number]["contact_info"]): FeResult => ({ id: "x", status: "FINISHED", cost: { credits: 11 }, data: [{ contact_info: ci }] });

describe("FullEnrich : choix du résultat", () => {
  it("retient l'email pro le plus probable s'il est délivrable, sinon un email valide de la liste", () => {
    expect(fePick(res({ most_probable_work_email: { email: "John.Snow@Example.com", status: "DELIVERABLE" } }), "em")).toEqual({ value: "john.snow@example.com", detail: "deliverable" });
    expect(fePick(res({ most_probable_work_email: { email: "bad@example.com", status: "INVALID" }, work_emails: [{ email: "ok@example.com", status: "CATCH_ALL" }] }), "em")).toEqual({ value: "ok@example.com", detail: "catch_all" });
    expect(fePick(res({ most_probable_work_email: null, work_emails: [] }), "em")).toBeNull();
    expect(fePick({ id: "x", status: "FINISHED", data: [] }, "em")).toBeNull();
  });
  it("retient le mobile le plus probable, sinon un mobile actif de la liste", () => {
    expect(fePick(res({ most_probable_phone: { number: "+33 6 12 34 56 78", line_type: "MOBILE", line_status: "ACTIVE" } }), "te")).toEqual({ value: "+33 6 12 34 56 78", detail: "mobile active" });
    expect(fePick(res({ most_probable_phone: null, phones: [{ number: "+33 1 00 00 00 00", line_type: "LANDLINE" }, { number: "+33 6 00 00 00 00", line_type: "MOBILE", line_status: "INACTIVE" }, { number: "+33 7 00 00 00 00", line_type: "MOBILE" }] }), "te")).toEqual({ value: "+33 7 00 00 00 00", detail: "mobile" });
    expect(fePick(res({ most_probable_phone: null, phones: [{ number: "+33 1 00 00 00 00", line_type: "LANDLINE" }] }), "te")).toBeNull();
  });
  it("déduit le domaine d'entreprise d'un email (hors webmails)", () => {
    expect(companyDomain("Jane@Acme.io")).toBe("acme.io");
    expect(companyDomain("jane@gmail.com")).toBe("");
    expect(companyDomain("")).toBe("");
  });
});
