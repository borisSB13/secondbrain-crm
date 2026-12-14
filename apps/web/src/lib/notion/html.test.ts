import { describe, expect, it } from "vitest";
import { blocksToHtml, dateInTitle, richHtml, type NotionBlock } from "./html";

const rt = (text: string, a: Record<string, boolean> = {}, href: string | null = null) => [{ plain_text: text, annotations: a, href }];

describe("blocksToHtml", () => {
  it("convertit titres, paragraphes, listes groupées, cases, citations et code", () => {
    const blocks: NotionBlock[] = [
      { type: "heading_1", heading_1: { rich_text: rt("Compte rendu") } },
      { type: "paragraph", paragraph: { rich_text: [...rt("Bonjour "), ...rt("gras", { bold: true }), ...rt(" & <lien>", {}, "https://ex.com")] } },
      { type: "bulleted_list_item", bulleted_list_item: { rich_text: rt("un") }, children: [{ type: "bulleted_list_item", bulleted_list_item: { rich_text: rt("sous") } }] },
      { type: "bulleted_list_item", bulleted_list_item: { rich_text: rt("deux") } },
      { type: "numbered_list_item", numbered_list_item: { rich_text: rt("premier") } },
      { type: "to_do", to_do: { rich_text: rt("fait"), checked: true } },
      { type: "to_do", to_do: { rich_text: rt("à faire"), checked: false } },
      { type: "quote", quote: { rich_text: rt("citation") } },
      { type: "divider", divider: {} },
      { type: "code", code: { rich_text: rt("x < 1") } },
      { type: "paragraph", paragraph: { rich_text: [] } },
      { type: "image", image: { caption: rt("photo") } },
    ];
    const h = blocksToHtml(blocks);
    expect(h).toBe('<h2>Compte rendu</h2><p>Bonjour <strong>gras</strong><a href="https://ex.com" target="_blank" rel="noopener noreferrer"> &amp; &lt;lien&gt;</a></p>'
      + "<ul><li><p>un</p><ul><li><p>sous</p></li></ul></li><li><p>deux</p></li></ul><ol><li><p>premier</p></li></ol>"
      + '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div><p>fait</p></div></li><li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>à faire</p></div></li></ul>'
      + "<blockquote><p>citation</p></blockquote><hr><pre><code>x &lt; 1</code></pre><p><em>[image : photo]</em></p>");
  });
  it("ignore les liens non sûrs et échappe le texte", () => {
    expect(richHtml(rt("x", {}, "javascript:alert(1)"))).toBe("x");
    expect(richHtml(rt("a\nb", { code: true, italic: true }))).toBe("<em><code>a<br>b</code></em>");
  });
});

describe("dateInTitle", () => {
  it("lit les formats courants", () => {
    expect(dateInTitle("RDV 12/03/2024 Danone")).toBe("2024-03-12");
    expect(dateInTitle("Call 5.6.24")).toBe("2024-06-05");
    expect(dateInTitle("2023-11-02 point")).toBe("2023-11-02");
    expect(dateInTitle("Réunion du 1er février 2025")).toBe("2025-02-01");
    expect(dateInTitle("Point Q3 2024")).toBe("");
    expect(dateInTitle("Version 13/14")).toBe("");
  });
});
