import { describe, expect, it } from "vitest";
import { mdParse, mdInline, mdPlain, mdToggleTask, mdExport, isHtmlNote, mdToHtml, htmlPlain, notePlain, htmlToggleTask, noteToggleTask, htmlToMd } from "@sbcrm/core";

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

describe("Notes HTML (éditeur WYSIWYG)", () => {
  const html = '<h2>Compte rendu</h2><p>Point <strong>important</strong> et <em>nuance</em> <a href="https://x.y">lien</a></p><ul data-type="taskList"><li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Envoyer la proposition</p></div></li><li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>One-pager</p></div></li></ul><ol><li><p>Un</p></li><li><p>Deux</p></li></ol><blockquote><p>citation</p></blockquote>';
  it("distingue HTML et Markdown", () => {
    expect(isHtmlNote(html)).toBe(true);
    expect(isHtmlNote("## Titre\n- a")).toBe(false);
    expect(isHtmlNote("")).toBe(false);
  });
  it("convertit l'ancien Markdown en HTML Tiptap", () => {
    const h = mdToHtml("## Compte rendu\n- Budget **2027**\n- [ ] Envoyer\n- [x] Fait\n\n> q\n\nTexte <script>");
    expect(h).toContain("<h3>Compte rendu</h3>");
    expect(h).toContain("<strong>2027</strong>");
    expect(h).toContain('<ul data-type="taskList"><li data-checked="false" data-type="taskItem">');
    expect(h).toContain('data-checked="true"');
    expect(h).toContain("&lt;script&gt;");
    expect(mdToHtml("")).toBe("");
  });
  it("produit un texte brut et un titre par défaut", () => {
    expect(htmlPlain(html)).toBe("Compte rendu Point important et nuance lien Envoyer la proposition One-pager Un Deux citation");
    expect(notePlain(html, 14)).toBe("Compte rendu…");
    expect(notePlain("## Titre\n- a")).toBe("Titre a");
    expect(htmlPlain("a &amp; b &lt;c&gt; &#39;d&#39; &#x27;e")).toBe("a & b <c> 'd' 'e");
  });
  it("coche la n-ième case HTML", () => {
    const t = htmlToggleTask(html, 0, true);
    expect(t).toContain('<li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked">');
    expect(t.match(/data-checked="true"/g)).toHaveLength(2);
    const u = noteToggleTask(t, 1, false);
    expect(u.match(/data-checked="true"/g)).toHaveLength(1);
    expect(u).toContain('<li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>One-pager</p>');
    expect(htmlToggleTask(html, 9, true)).toBe(html);
  });
  it("exporte une note HTML en Markdown", () => {
    const md = htmlToMd(html);
    expect(md).toBe("## Compte rendu\n\nPoint **important** et _nuance_ [lien](https://x.y)\n- [ ] Envoyer la proposition\n- [x] One-pager\n\n1. Un\n2. Deux\n\n> citation\n");
    expect(mdExport({ title: "T", date: "d", account: "A", participants: [], author: "", brief: "", body: "<p>Hello <strong>x</strong></p>" })).toContain("\nHello **x**\n");
    expect(htmlToMd("<ul><li><p>a</p><ul><li><p>b</p></li></ul></li></ul>")).toBe("- a\n  - b\n");
  });
});
