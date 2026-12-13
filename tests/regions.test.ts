import { describe, it, expect } from "vitest";
import { REGIONS, regionOf, migrateRegion } from "@sbcrm/core";

describe("régions commerciales", () => {
  it("quatre régions", () => { expect([...REGIONS].sort()).toEqual(["Europe", "JAPAC", "LATAM", "NORAM"]); });
  it("déduit la région d'un pays libre", () => {
    expect(regionOf("France")).toBe("Europe"); expect(regionOf("Paris, Île-de-France")).toBe("Europe"); expect(regionOf("Royaume-Uni")).toBe("Europe"); expect(regionOf("Emirats Arabes Unis")).toBe("Europe");
    expect(regionOf("USA")).toBe("NORAM"); expect(regionOf("New York")).toBe("NORAM"); expect(regionOf("Canada")).toBe("NORAM");
    expect(regionOf("Brésil")).toBe("LATAM"); expect(regionOf("Mexico")).toBe("LATAM");
    expect(regionOf("Japon")).toBe("JAPAC"); expect(regionOf("Singapore")).toBe("JAPAC"); expect(regionOf("Australia")).toBe("JAPAC");
    expect(regionOf("")).toBe(""); expect(regionOf("Atlantis")).toBe("");
  });
  it("migre les anciennes valeurs", () => {
    expect(migrateRegion("EMEA")).toBe("Europe"); expect(migrateRegion("France")).toBe("Europe"); expect(migrateRegion("", "US")).toBe("NORAM"); expect(migrateRegion("", "")).toBe(""); expect(migrateRegion("APAC")).toBe("JAPAC");
  });
});
