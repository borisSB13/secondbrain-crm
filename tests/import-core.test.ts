import { describe, it, expect } from "vitest";
import { splitName, countryOf, accKey, guessJc, guessJcFrom, autoMap, importColumns, guessHeaderRow, buildRecords, buildIndexes, resolveRecord, liKey, mergeDefault } from "@sbcrm/core";

describe("import : noms, pays, comptes", () => {
  it("découpe prénom / nom selon les majuscules", () => {
    expect(splitName("Jean Martin")).toEqual({ fn: "Jean", ln: "Martin" });
    expect(splitName("MARTIN Jean")).toEqual({ fn: "Jean", ln: "MARTIN" });
    expect(splitName("Jean DE LA TOUR")).toEqual({ fn: "Jean", ln: "DE LA TOUR" });
    expect(splitName("Martin")).toEqual({ fn: "", ln: "Martin" });
  });
  it("normalise le pays à partir d'un lieu libre", () => {
    expect(countryOf("Paris, Île-de-France")).toBe("France");
    expect(countryOf("Royaume-Uni")).toBe("UK");
    expect(countryOf("Munich")).toBe("Germany");
    expect(countryOf("75008 Paris")).toBe("France");
    expect(countryOf("Spain")).toBe("Spain");
    expect(countryOf("")).toBe("");
  });
  it("clé de compte sans forme juridique", () => {
    expect(accKey("Ipsen SA")).toBe(accKey("IPSEN"));
    expect(accKey("Laboratoires Servier")).toBe("servier");
    expect(liKey("https://www.linkedin.com/in/jean-martin-12/")).toBe("jean-martin-12");
  });
  it("devine la catégorie depuis le poste", () => {
    expect(guessJc("Directeur Général")).toBe("CEO");
    expect(guessJc("Head of Sales Operations")).toBe("Sales ops");
    expect(guessJcFrom("Responsable CRM Veeva", [{ value: "CRM", label: "CRM" }, { value: "IT", label: "IT" }])).toBe("CRM");
    expect(guessJcFrom("Chef de projet digital", [{ value: "Dig", label: "Digital" }])).toBe("Dig");
  });
});

describe("import : mapping automatique et dédoublonnage", () => {
  const rows = [["Liste salon", "", "", ""], ["Prénom", "Nom", "E-mail", "Société", "Fonction", "Pays"], ["Jean", "Martin", "jean.martin@ipsen.com", "Ipsen", "CIO", "France"], ["Anna", "Rossi", "anna@novacorp.it", "Novacorp", "CMO", "Milan"], ["Jean", "Martin", "jean.martin@ipsen.com", "Ipsen", "", ""]];
  it("repère la ligne d'en-tête et mappe les colonnes", () => {
    const h = guessHeaderRow(rows); expect(h).toBe(1);
    const cols = importColumns(rows, h); const map = autoMap(cols);
    expect(map).toEqual(["fn", "ln", "em", "acc", "ti", "lo"]);
  });
  it("construit les enregistrements et détecte les doublons", () => {
    const lists = { ct: [{ value: "Pas adressé", label: "Pas adressé" }], jc: [{ value: "IT", label: "IT" }, { value: "CMO", label: "CMO" }], ap: [], events: [{ id: "Pharma Days", label: "Pharma Days" }] };
    const recs = buildRecords(rows, 1, ["fn", "ln", "em", "acc", "ti", "lo"], { evOn: true, ev: "pharma days", evDate: "", cp: "", ap: "", st: "Pas adressé", q: "BL", owner: "BL", region: "auto", acc: "" }, lists);
    expect(recs).toHaveLength(3);
    expect(recs[0]).toMatchObject({ fn: "Jean", ln: "Martin", em: "jean.martin@ipsen.com", jc: "IT", lo: "France", ev: ["Pharma Days"] });
    expect(recs[1].lo).toBe("Italy"); expect(recs[1].nt).toContain("Lieu : Milan"); expect(recs[1].jc).toBe("CMO");
    const X = buildIndexes([{ id: "c1", fn: "Jean", ln: "Martin", em: "jean.martin@ipsen.com", li: "", a: "ipsen" }, { id: "c2", fn: "Paul", ln: "Durand", em: "p@novacorp.it", li: "", a: "novacorp" }], [{ id: "ipsen", n: "Ipsen SA" }, { id: "novacorp", n: "Novacorp" }]);
    const r0 = resolveRecord(recs[0], X, "", () => true); expect(r0).toMatchObject({ accId: "ipsen", accVia: "nom", ok: true, dup: { type: "email", cid: "c1" } });
    const r1 = resolveRecord({ ...recs[1], acc: "" }, X, "", () => true); expect(r1).toMatchObject({ accId: "novacorp", accVia: "domaine email", ok: true, dup: null });
    const r2 = resolveRecord({ ...recs[1], acc: "", em: "x@gmail.com" }, X, "", () => true); expect(r2).toMatchObject({ ok: false, err: "Société manquante" });
  });
  it("règles par défaut de fusion", () => {
    expect(mergeDefault({ status: "Contacté", notes: "" }, { status: "RDV confirmé", notes: "x" }, "status")).toBe("b");
    expect(mergeDefault({ notes: "a" }, { notes: "b" }, "notes")).toBe("both");
    expect(mergeDefault({ title: "" }, { title: "DSI" }, "title")).toBe("b");
    expect(mergeDefault({ title: "CEO" }, { title: "DSI" }, "title")).toBe("a");
  });
});
