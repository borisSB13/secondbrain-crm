import { htmlEscape } from "@sbcrm/core";

/**
 * Blocs Notion → HTML du sous-ensemble compris par l'éditeur de notes (Tiptap) : titres, paragraphes, listes,
 * cases à cocher, citations, séparateurs, code ; en ligne : gras, italique, souligné, barré, code, liens.
 * Pur (pas d'appel réseau) : l'arbre de blocs est lu par `fetchBlockTree` dans pages.ts.
 */
export type NotionRichText = { plain_text?: string; href?: string | null; annotations?: { bold?: boolean; italic?: boolean; strikethrough?: boolean; underline?: boolean; code?: boolean } };
export type NotionBlock = { id?: string; type: string; has_children?: boolean; children?: NotionBlock[] } & Record<string, unknown>;

const SAFE_HREF = /^(https?:\/\/|mailto:|tel:)/i;

export function richHtml(rt: unknown): string {
  if (!Array.isArray(rt)) return "";
  return (rt as NotionRichText[]).map((t) => {
    let s = htmlEscape(t.plain_text ?? "").replace(/\n/g, "<br>");
    const a = t.annotations ?? {};
    if (a.code) s = `<code>${s}</code>`;
    if (a.bold) s = `<strong>${s}</strong>`;
    if (a.italic) s = `<em>${s}</em>`;
    if (a.underline) s = `<u>${s}</u>`;
    if (a.strikethrough) s = `<s>${s}</s>`;
    if (t.href && SAFE_HREF.test(t.href)) s = `<a href="${htmlEscape(t.href)}" target="_blank" rel="noopener noreferrer">${s}</a>`;
    return s;
  }).join("");
}

const data = (b: NotionBlock) => (b[b.type] ?? {}) as Record<string, unknown>;
const kids = (b: NotionBlock): string => (b.children?.length ? blocksToHtml(b.children) : "");

/** HTML d'une liste de blocs (les blocs de liste consécutifs sont regroupés dans un même ul / ol). */
export function blocksToHtml(blocks: NotionBlock[]): string {
  const out: string[] = [];
  let i = 0;
  while (i < blocks.length) {
    const b = blocks[i]; const t = b.type;
    if (t === "bulleted_list_item" || t === "numbered_list_item" || t === "to_do") {
      const items: string[] = []; const kind = t;
      while (i < blocks.length && blocks[i].type === kind) {
        const x = blocks[i]; const d = data(x); const inner = `<p>${richHtml(d.rich_text)}</p>${kids(x)}`;
        items.push(kind === "to_do" ? `<li data-type="taskItem" data-checked="${d.checked ? "true" : "false"}"><label><input type="checkbox"${d.checked ? ' checked="checked"' : ""}><span></span></label><div>${inner}</div></li>` : `<li>${inner}</li>`);
        i++;
      }
      out.push(kind === "numbered_list_item" ? `<ol>${items.join("")}</ol>` : kind === "to_do" ? `<ul data-type="taskList">${items.join("")}</ul>` : `<ul>${items.join("")}</ul>`);
      continue;
    }
    i++;
    const d = data(b);
    const text = richHtml(d.rich_text);
    switch (t) {
      case "paragraph": if (text.trim()) out.push(`<p>${text}</p>`); out.push(kids(b)); break;
      case "heading_1": out.push(`<h2>${text}</h2>`, kids(b)); break;
      case "heading_2": out.push(`<h3>${text}</h3>`, kids(b)); break;
      case "heading_3": out.push(`<h4>${text}</h4>`, kids(b)); break;
      case "quote": out.push(`<blockquote><p>${text}</p>${kids(b)}</blockquote>`); break;
      case "callout": { const ic = (d.icon as { emoji?: string } | null)?.emoji; out.push(`<blockquote><p>${ic ? htmlEscape(ic) + " " : ""}${text}</p>${kids(b)}</blockquote>`); break; }
      case "toggle": out.push(`<p><strong>${text}</strong></p>`, kids(b)); break;
      case "divider": out.push("<hr>"); break;
      case "code": out.push(`<pre><code>${richHtml(d.rich_text)}</code></pre>`); break;
      case "table": out.push(kids(b)); break;
      case "table_row": out.push(`<p>${((d.cells as unknown[]) ?? []).map(richHtml).join(" | ")}</p>`); break;
      case "child_page": out.push(`<p>📄 ${htmlEscape(String(d.title ?? ""))}</p>`); break;
      case "child_database": out.push(`<p>🗂 ${htmlEscape(String(d.title ?? ""))}</p>`); break;
      case "bookmark": case "embed": case "link_preview": { const u = String(d.url ?? ""); if (SAFE_HREF.test(u)) out.push(`<p><a href="${htmlEscape(u)}" target="_blank" rel="noopener noreferrer">${htmlEscape(u)}</a></p>`); break; }
      case "image": case "file": case "pdf": case "video": case "audio": { const cap = richHtml(d.caption); out.push(`<p><em>[${t === "image" ? "image" : "fichier"}${cap ? " : " + cap : ""}]</em></p>`); break; }
      case "equation": out.push(`<p><code>${htmlEscape(String(d.expression ?? ""))}</code></p>`); break;
      case "column_list": case "column": case "synced_block": case "template": out.push(kids(b)); break;
      default: if (text.trim()) out.push(`<p>${text}</p>`); out.push(kids(b));
    }
  }
  return out.filter(Boolean).join("");
}

/** Date d'une page : première propriété de type date, sinon vide. */
export function pageDateProperty(page: Record<string, unknown>): string {
  const props = (page.properties ?? {}) as Record<string, { type?: string; date?: { start?: string } | null }>;
  for (const p of Object.values(props)) if (p?.type === "date" && p.date?.start) return String(p.date.start).slice(0, 10);
  return "";
}

/** Date lisible dans un titre : « 12/03/2024 », « 12.03.24 », « 2024-03-12 », « 12 mars 2024 ». */
export function dateInTitle(title: string): string {
  const s = String(title ?? "");
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/(?<!\d)(\d{1,2})[./](\d{1,2})[./](\d{2,4})(?!\d)/);
  if (m) { const y = m[3].length === 2 ? "20" + m[3] : m[3]; const mo = +m[2], d = +m[1]; if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`; }
  const MONTHS = ["janv", "fevr", "mars", "avr", "mai", "juin", "juil", "aout", "sept", "oct", "nov", "dec"];
  m = s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().match(/(?<!\d)(\d{1,2})(?:er)?\s+([a-z]{3,9})\.?\s+(\d{4})/);
  if (m) { const mo = MONTHS.findIndex((x) => m![2].startsWith(x)); if (mo >= 0) return `${m[3]}-${String(mo + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
  return "";
}
