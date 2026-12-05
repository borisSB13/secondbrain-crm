import { describe, it, expect } from "vitest";
import { evKey, resolveAlias, isoDateOrNull, coerceIsoDate, isKeyPeopleCategory, lastContactOf, gmailDates, gmailThreadCount, norm, notionPageKey, toIntOrNull, toBool } from "@sbcrm/core";

describe("evKey (compatibilité clés d'évènement de l'ancienne app)", () => {
  it("reproduit les clés hachées présentes dans l'export réel", () => {
    expect(evKey("Veeva Summit 2026 – Contacts")).toBe("exhttp3");
    expect(evKey("Future Pharma Amsterdam Oct. 2026")).toBe("e1cnxwfp");
    expect(evKey("Reuters Pharma Commercial Data & Tech 2026 LONDON")).toBe("e19ebobg");
  });
});

describe("alias", () => {
  const A = { ct: { Dead: "Not interested" }, ev: { A: "B", B: "C", X: "" , Loop: "Loop2", Loop2: "Loop" } };
  it("applique un alias simple", () => expect(resolveAlias(A, "ct", "Dead")).toBe("Not interested"));
  it("laisse les valeurs sans alias", () => expect(resolveAlias(A, "ct", "Contacté")).toBe("Contacté"));
  it("suit les chaînes", () => expect(resolveAlias(A, "ev", "A")).toBe("C"));
  it("retourne vide pour une valeur retirée", () => expect(resolveAlias(A, "ev", "X")).toBe(""));
  it("ne boucle pas", () => expect(["Loop", "Loop2"]).toContain(resolveAlias(A, "ev", "Loop")));
  it("ignore un kind inconnu", () => expect(resolveAlias(A, "zz", "v")).toBe("v"));
});

describe("dates", () => {
  it("valide les dates réelles", () => { expect(isoDateOrNull("2026-02-28")).toBe("2026-02-28"); expect(isoDateOrNull("2026-02-29")).toBeNull(); expect(isoDateOrNull("2024-02-29")).toBe("2024-02-29"); expect(isoDateOrNull("")).toBeNull(); });
  it("ramène un jour inexistant à la fin du mois", () => { expect(coerceIsoDate("2025-09-31")).toEqual({ date: "2025-09-30", fixed: true }); expect(coerceIsoDate("2026-11-18")).toEqual({ date: "2026-11-18", fixed: false }); expect(coerceIsoDate("n/a")).toEqual({ date: null, fixed: false }); });
});

describe("key people", () => {
  const labels: Record<string, string> = { "Sales ops": "Commercial Excellence", CMO: "Marketing", VP: "VP Sales" };
  const labelOf = (jc: string) => labels[jc] ?? jc;
  it("IT, Digital et Commercial Excellence sont key people", () => {
    expect(isKeyPeopleCategory("IT", labelOf)).toBe(true);
    expect(isKeyPeopleCategory("Digital", labelOf)).toBe(true);
    expect(isKeyPeopleCategory("Sales ops", labelOf)).toBe(true);
  });
  it("Marketing n'est pas key people", () => { expect(isKeyPeopleCategory("CMO", labelOf)).toBe(false); expect(isKeyPeopleCategory("VP", labelOf)).toBe(false); expect(isKeyPeopleCategory("", labelOf)).toBe(false); });
});

describe("dernier contact", () => {
  it("prend le max entre CRM, Notion et Gmail", () => {
    expect(lastContactOf({ crm: ["2026-01-10"], notion: ["2026-03-01"], gmail: ["2026-02-01"] })).toEqual({ date: "2026-03-01", source: "Notion" });
    expect(lastContactOf({ crm: ["2026-01-10", "2026-05-02"], gmail: ["2026-02-01"] })).toEqual({ date: "2026-05-02", source: "CRM" });
    expect(lastContactOf({})).toEqual({ date: "", source: "" });
  });
  it("lit les fils Gmail", () => {
    const gml = { BL_t1: { by: "BL", dir: "out", dt: "2025-11-27", n: 2 }, PM_t1: { by: "PM", dir: "in", dt: "2026-11-18", n: 1 }, BL_t2: null };
    expect(gmailDates(gml)).toEqual(["2025-11-27", "2026-11-18"]);
    expect(gmailThreadCount(gml)).toBe(1);
  });
});

describe("utilitaires", () => {
  it("norm ignore accents et casse", () => expect(norm("  Élodie  DURAND ")).toBe("elodie durand"));
  it("notionPageKey", () => expect(notionPageKey("https://app.notion.com/p/42c8e4bf166f81c8be58e939e88448b3")).toBe("p42c8e4bf166f81c8be58e939e88448b3"));
  it("toIntOrNull / toBool", () => { expect(toIntOrNull("8000")).toBe(8000); expect(toIntOrNull("50 en France")).toBeNull(); expect(toIntOrNull(12.7)).toBe(12); expect(toBool(1)).toBe(true); expect(toBool("")).toBe(false); });
});
