import { describe, expect, it } from "vitest";
import { matchNotionNote, type MatchInput } from "./notionMatch";

const base: MatchInput = {
  pageKey: "p" + "a".repeat(32), title: "Point Danone 12/03/2024 avec Marie Dupont", bodyText: "Présents : Jean Martin. Prochaine étape…",
  cacheDate: "", propertyDate: "", titleDate: "2024-03-12", createdDate: "2024-03-13",
  linkedContactIds: [],
  contacts: [{ id: "c1", firstName: "Marie", lastName: "Dupont", email: "marie@danone.com" }, { id: "c2", firstName: "Jean", lastName: "Martin", email: "" }, { id: "c3", firstName: "Luc", lastName: "Bernard", email: "" }],
  interactions: [],
};

describe("matchNotionNote", () => {
  it("prend la date du cache avant celle du titre, reconnaît les participants cités et propose la création", () => {
    const r = matchNotionNote({ ...base, cacheDate: "2024-03-11" });
    expect(r.date).toBe("2024-03-11"); expect(r.dateSource).toBe("cache");
    expect(r.contactIds).toEqual(["c1", "c2"]);
    expect(r.action).toBe("create"); expect(r.confidence).toBe("high");
  });
  it("fusionne avec le RDV du même jour, préféré à un call", () => {
    const r = matchNotionNote({ ...base, interactions: [{ id: "x1", date: "2024-03-12", type: "Call", notionKey: "", title: "", text: "Call" }, { id: "x2", date: "2024-03-12", type: "RDV", notionKey: "", title: "Réunion", text: "" }] });
    expect(r.action).toBe("merge"); expect(r.targetIxId).toBe("x2"); expect(r.targetTitle).toBe("Réunion");
  });
  it("met à jour la note qui porte déjà ce lien Notion", () => {
    const r = matchNotionNote({ ...base, interactions: [{ id: "x9", date: "2020-01-01", type: "RDV", notionKey: base.pageKey, title: "Ancienne", text: "" }] });
    expect(r.action).toBe("update"); expect(r.targetIxId).toBe("x9");
  });
  it("date de création seule → confiance moyenne avec participants, faible sans", () => {
    expect(matchNotionNote({ ...base, titleDate: "", linkedContactIds: ["c3"] }).confidence).toBe("medium");
    const r = matchNotionNote({ ...base, titleDate: "", title: "Divers", bodyText: "" });
    expect(r.confidence).toBe("low"); expect(r.dateSource).toBe("created"); expect(r.contactIds).toEqual([]);
  });
  it("garde les contacts liés dans notion_note_links même s'ils ne sont pas cités", () => {
    expect(matchNotionNote({ ...base, linkedContactIds: ["c3"] }).contactIds).toEqual(["c1", "c2", "c3"]);
  });
});
