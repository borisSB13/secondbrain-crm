import { describe, expect, it } from "vitest";
import { enrichBlockReason } from "./enrichRules";

const base = { email: "", phone: "", badEmails: [] as string[], badPhones: [] as string[] };

describe("enrichBlockReason", () => {
  it("autorise la recherche quand le champ est vide et rien n'est signalé", () => {
    expect(enrichBlockReason(base, "em")).toBeNull();
    expect(enrichBlockReason(base, "te")).toBeNull();
  });
  it("bloque quand le champ est déjà renseigné", () => {
    expect(enrichBlockReason({ ...base, email: "a@b.io" }, "em")).toMatch(/déjà renseigné/);
    expect(enrichBlockReason({ ...base, phone: "+33 6" }, "te")).toMatch(/déjà renseigné/);
    expect(enrichBlockReason({ ...base, email: "a@b.io" }, "te")).toBeNull();
  });
  it("bloque définitivement dès qu'une valeur a été signalée fausse, même champ vidé", () => {
    expect(enrichBlockReason({ ...base, badEmails: ["x@b.io"] }, "em")).toMatch(/signalé faux/);
    expect(enrichBlockReason({ ...base, badPhones: ["+33 6"] }, "te")).toMatch(/signalé faux/);
    expect(enrichBlockReason({ ...base, badPhones: ["+33 6"] }, "em")).toBeNull();
  });
});
