import { describe, it, expect } from "vitest";
import { chooseNotesDb, mdToBlocks, richText } from "./notesPure";

describe("choix de la base de notes", () => {
  const dbs = [{ id: "11111111111111111111111111111111", title: "Pipe", pageUrl: "" }, { id: "2".repeat(32), title: "Divers", pageUrl: "" }, { id: "3".repeat(32), title: "Notes Ipsen", pageUrl: "" }];
  it("préfère une base dont le titre évoque des notes, jamais Pipe", () => { expect(chooseNotesDb(dbs)?.title).toBe("Notes Ipsen"); });
  it("sinon la première candidate hors Pipe", () => { expect(chooseNotesDb(dbs.slice(0, 2))?.title).toBe("Divers"); });
  it("Pipe reconnue par son identifiant", () => { expect(chooseNotesDb([{ id: "1".repeat(32), title: "Suivi", pageUrl: "" }], "p" + "1".repeat(32))).toBeNull(); });
  it("aucune base → null", () => { expect(chooseNotesDb([])).toBeNull(); });
  it("« Compte rendu » et « CR » comptent", () => { expect(chooseNotesDb([{ id: "a".repeat(32), title: "Divers", pageUrl: "" }, { id: "b".repeat(32), title: "CR réunions", pageUrl: "" }])?.title).toBe("CR réunions"); });
});
describe("markdown → blocs Notion", () => {
  it("titres, listes, cases, citation, paragraphes et liens", () => {
    const b = mdToBlocks("## Participants\n- Jean Dupont — DSI (Ipsen)\n- [ ] relancer\n\n> citation\nTexte sur\ndeux lignes\n\n[Voir](https://notes.granola.ai/d/x)");
    expect(b.map((x) => x.type)).toEqual(["heading_2", "bulleted_list_item", "to_do", "quote", "paragraph", "paragraph"]);
    const last = b[5] as { paragraph: { rich_text: { text: { content: string; link?: { url: string } } }[] } };
    expect(last.paragraph.rich_text[0].text.link?.url).toBe("https://notes.granola.ai/d/x");
  });
  it("gras et texte long découpé", () => {
    const r = richText("a **gras** b"); expect(r.map((x) => x.text.content)).toEqual(["a ", "gras", " b"]); expect(r[1].annotations?.bold).toBe(true);
    expect(richText("x".repeat(4000)).length).toBe(3);
  });
});
