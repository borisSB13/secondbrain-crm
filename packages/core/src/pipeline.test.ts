import { describe, it, expect } from "vitest";
import { PIPE_STAGES, defaultProbabilities, normalizeSettings, pipelineAgg, fmtK, parseAmount, matchStage, matchDealAccount, dealKey, parseYear, parseQuarter, dealStatus, historyLabel } from "./pipeline";

describe("pipeline : réglages", () => {
  it("probabilités par défaut et objectifs normalisés", () => {
    const s = normalizeSettings({ probabilities: { "3. Nego": 0.6, Inconnue: 0.9, "4. Legal": "75 %" }, objectives: { "2026": { ps: "250", arr: 400 }, abc: { ps: 1 } }, sheetId: " x " });
    expect(s.probabilities["3. Nego"]).toBe(0.6); expect(s.probabilities["1. Discovery"]).toBe(0.1); expect(s.probabilities["4. Legal"]).toBe(0.75); expect("Inconnue" in s.probabilities).toBe(false);
    expect(s.objectives).toEqual({ "2026": { ps: 250, arr: 400 } }); expect(s.sheetId).toBe("x");
    expect(normalizeSettings(null).probabilities).toEqual(defaultProbabilities());
  });
});
describe("pipeline : calculs et formats", () => {
  it("agrège brut et pondéré (vide = 0)", () => {
    const a = pipelineAgg([{ stage: "6. Closed", ps: 90, arr: 45 }, { stage: "3. Nego", ps: null, arr: 100 }, { stage: "Perdu", ps: 50, arr: 50 }], defaultProbabilities());
    expect(a).toEqual({ n: 3, ps: 140, arr: 195, psW: 90, arrW: 95 });
  });
  it("formate en k€ avec virgule et 1 décimale max", () => {
    expect(fmtK(12.5)).toBe("12,5 k€"); expect(fmtK(700)).toBe("700 k€"); expect(fmtK(12.46)).toBe("12,5 k€"); expect(fmtK(null)).toBe("");
  });
  it("lit les montants saisis", () => { expect(parseAmount("12,5")).toBe(12.5); expect(parseAmount(" 1 200 ")).toBe(1200); expect(parseAmount("")).toBeNull(); expect(parseAmount("abc")).toBeNull(); });
  it("année et trimestre", () => { expect(parseYear("2026.0")).toBe(2026); expect(parseYear("26")).toBeNull(); expect(parseQuarter("q3")).toBe("Q3"); expect(parseQuarter("T2")).toBe("Q2"); expect(parseQuarter("")).toBe(""); });
  it("statut dérivé", () => { expect(dealStatus("6. Closed")).toBe("won"); expect(dealStatus("Perdu")).toBe("lost"); expect(dealStatus("2. Evaluation")).toBe("open"); });
});
describe("pipeline : import", () => {
  it("reconnaît les étapes sans casse ni accents", () => {
    expect(matchStage("NÉGO")).toBe("3. Nego"); expect(matchStage("4. legal")).toBe("4. Legal"); expect(matchStage("closed won")).toBe("6. Closed"); expect(matchStage("perdu")).toBe("Perdu"); expect(matchStage("???")).toBe("1. Discovery"); expect(matchStage("5")).toBe("5. Closing");
  });
  it("rattache un deal à un compte par mots entiers, correspondance la plus longue", () => {
    const A = [{ id: "a1", name: "Pierre Fabre" }, { id: "a2", name: "Fabre Santé (groupe)" }, { id: "a3", name: "Sanofi" }, { id: "a4", name: "The Lab" }];
    expect(matchDealAccount("Pilote Pierre Fabre FR", A)).toBe("a1");
    expect(matchDealAccount("Extension Sanofi Pasteur", A)).toBe("a3");
    expect(matchDealAccount("Deal Sanofix", A)).toBeNull();
    expect(matchDealAccount("Projet fabre", A)).toBe("a2"); // premier mot « fabre » (≥ 3 lettres), « santé » ignoré par les mots vides
    expect(matchDealAccount("the big one", A)).toBeNull(); // « the » est un mot vide, « lab » absent
  });
  it("clé de dédoublonnage", () => { expect(dealKey("Pilote  FR", 2026, "Q4")).toBe(dealKey("pilote fr", 2026, "Q4")); expect(dealKey("A", 2026, "Q4")).not.toBe(dealKey("A", 2026, "Q3")); });
  it("libellés d'historique", () => { expect(historyLabel({ kind: "st", from: "2. Evaluation", to: "3. Nego" })).toEqual({ text: "", from: "Evaluation", to: "Nego" }); expect(historyLabel({ kind: "new", from: "", to: "" }).text).toBe("création"); });
  it("7 étapes ordonnées", () => { expect(PIPE_STAGES.map((s) => s.p)).toEqual([0.1, 0.25, 0.5, 0.75, 0.9, 1, 0]); });
});
