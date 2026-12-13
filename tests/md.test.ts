import { describe, expect, it } from "vitest";
import { mdParse, mdInline, mdPlain, mdToggleTask, mdExport } from "@sbcrm/core";

describe("Markdown des notes de RDV", () => {
  it("découpe titres, listes, cases à cocher, citations et paragraphes", () => {
    const b = mdParse("## Compte rendu\n- Budget **2027** confirmé\n- [ ] Envoyer la proposition\n- [x] One-pager\n\n1. Un\n2. Deux\n> citation\nsur deux lignes\n\nTexte final\nsuite");
    expect(b.map((x) => x.t)).toEqual(["h", "ul", "ol", "quote", "p", "p"]);
    expect(b[0]).toMatchObject({ t: "h", level: 2 });
    const ul = b[1] as Extract<ReturnType<typeof mdParse>[number], { t: "ul" }>;
    expect(ul.items).toHaveLength(3);
    expect(ul.items[0].task).toBeUndefined();
    expect(ul.items[1]).toMatchObject({ task: true, done: false });
    expect(ul.items[2]).toMatchObject({ task: true, done: true });
    expect((b[5] as { inl: { v: string }[] }).inl[0].v).toBe("Texte final suite");
  });
  it("gère gras, italique, code et liens sûrs uniquement", () => {
    expect(mdInline("a **b** _c_ `d` [e](https://x.y) [f](javascript:alert(1)) 2*3*4")).toEqual([
      { t: "text", v: "a " }, { t: "b", v: "b" }, { t: "text", v: " " }, { t: "i", v: "c" }, { t: "text", v: " " }, { t: "code", v: "d" }, { t: "text", v: " " },
      { t: "a", v: "e", href: "https://x.y" }, { t: "text", v: " " }, { t: "text", v: "f" }, { t: "text", v: ") 2*3*4" },
    ]);
  });
  it("produit un aperçu en texte brut et tronque", () => {
    expect(mdPlain("## Titre\n- **gras** et [lien](https://a.b)\n\n> q")).toBe("Titre gras et lien q");
    expect(mdPlain("abcdefghij", 6)).toBe("abcde…");
  });
  it("coche la n-ième tâche sans toucher au reste", () => {
    const src = "- [ ] a\n- texte\n- [x] b\n- [ ] c";
    expect(mdToggleTask(src, 1, false)).toBe("- [ ] a\n- texte\n- [ ] b\n- [ ] c");
    expect(mdToggleTask(src, 2, true)).toBe("- [ ] a\n- texte\n- [x] b\n- [x] c");
    expect(mdToggleTask(src, 9, true)).toBe(src);
  });
  it("exporte un fichier .md complet", () => {
    const out = mdExport({ title: "Point", date: "09/12/2026", account: "Vireo", participants: ["A", "B"], author: "Boris", brief: "### ✦ Brief", body: "- x" });
    expect(out).toBe("# Point\n\n09/12/2026 · Vireo · A, B · Boris\n\n### ✦ Brief\n\n- x\n");
  });
});
