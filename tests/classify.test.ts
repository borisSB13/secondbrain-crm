import { describe, it, expect } from "vitest";
import { classifyTitlesPrompt, classifyCountriesPrompt, classifyClean, classifySchema } from "@sbcrm/ai";

const cats = [{ value: "Sales ops", label: "Commercial Excellence" }, { value: "IT", label: "IT" }, { value: "Divers", label: "Divers" }];

describe("classification à l'import (IA)", () => {
  it("prompt des postes : liste des catégories et intitulés numérotés", () => {
    const { prompt, system } = classifyTitlesPrompt(["Head of SFE", "CIO"], cats);
    expect(system).toMatch(/SecondBrain/); expect(prompt).toContain("- Sales ops (Commercial Excellence)"); expect(prompt).toContain("0\tHead of SFE"); expect(prompt).toContain("1\tCIO");
  });
  it("prompt des régions : les 4 régions", () => {
    const { prompt } = classifyCountriesPrompt(["Atlantis"], ["Europe", "NORAM", "LATAM", "JAPAC"]);
    expect(prompt).toContain("Europe, NORAM, LATAM, JAPAC"); expect(prompt).toContain("0\tAtlantis");
  });
  it("nettoyage : indices valides, valeur ou libellé, sans casse", () => {
    const r = classifySchema.parse({ items: [{ i: 0, v: "commercial excellence" }, { i: 1, v: "it" }, { i: 2, v: "Inconnu" }, { i: 9, v: "IT" }, { i: -1, v: "IT" }] });
    const m = classifyClean(r, 3, cats);
    expect([...m.entries()]).toEqual([[0, "Sales ops"], [1, "IT"]]);
    expect(classifyClean(null, 3, cats).size).toBe(0);
  });
});
