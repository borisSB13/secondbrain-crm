import { norm, notionPageKey } from "@sbcrm/core";

/**
 * Règles pures de l'intégration Granola → Notion → CRM (testables sans réseau) :
 * choix de la base de notes d'un compte, conversion markdown → blocs Notion.
 */
export type NotionDb = { id: string; title: string; pageUrl: string };
export type NotionNoteRow = { url: string; title: string; date: string; db?: string };
export type NotionInventory = { pages: { u: string; t: string }[]; databases: NotionDb[]; notes: NotionNoteRow[]; nolink: boolean; at: number; fresh: boolean };

/** Base « Pipe » : clé (notionPageKey) de la data source configurée, sinon titre contenant « pipe ». */
export function isPipeDb(db: NotionDb, pipeKey: string): boolean {
  const k = notionPageKey(db.id.replace(/-/g, ""));
  return (!!pipeKey && !!k && k === pipeKey) || /\bpipe\b/i.test(db.title);
}
/** §2.3 : 1re base dont le titre évoque des notes / réunions, sinon la 1re base candidate (hors Pipe), sinon null. */
export function chooseNotesDb(databases: NotionDb[], pipeKey = ""): NotionDb | null {
  const cands = databases.filter((d) => !isPipeDb(d, pipeKey));
  return cands.find((d) => /note|prise|call|meeting|réunion|reunion|compte.?rendu|\bcr\b/i.test(norm(d.title) + " " + d.title)) ?? cands[0] ?? null;
}

// ---- markdown → blocs Notion
type Rich = { type: "text"; text: { content: string; link?: { url: string } }; annotations?: { bold?: boolean; italic?: boolean; code?: boolean } };
export type NotionBlockOut = Record<string, unknown>;
const MAX_TEXT = 1900;
function pushText(out: Rich[], s: string, ann?: Rich["annotations"], link?: string) {
  for (let i = 0; i < s.length; i += MAX_TEXT) { const r: Rich = { type: "text", text: { content: s.slice(i, i + MAX_TEXT) } }; if (link) r.text.link = { url: link }; if (ann) r.annotations = ann; out.push(r); }
}
/** Texte enrichi : liens [texte](url), **gras**, _italique_, `code` ; le reste en texte simple. */
export function richText(s: string): Rich[] {
  const out: Rich[] = []; const re = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*|`([^`]+)`|(?<![\w*])_([^_]+)_(?![\w*])/g;
  let i = 0, m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > i) pushText(out, s.slice(i, m.index));
    if (m[1]) pushText(out, m[1], undefined, m[2]); else if (m[3]) pushText(out, m[3], { bold: true }); else if (m[4]) pushText(out, m[4], { code: true }); else if (m[5]) pushText(out, m[5], { italic: true });
    i = m.index + m[0].length;
  }
  if (i < s.length) pushText(out, s.slice(i));
  return out.length ? out : [{ type: "text", text: { content: "" } }];
}
/** Markdown simple (titres, listes, cases à cocher, citations, paragraphes) → blocs Notion. Lignes vides ignorées. */
export function mdToBlocks(md: string): NotionBlockOut[] {
  const out: NotionBlockOut[] = [];
  const para: string[] = [];
  const flush = () => { if (para.length) { out.push({ object: "block", type: "paragraph", paragraph: { rich_text: richText(para.join(" ")) } }); para.length = 0; } };
  for (const raw of md.replace(/\r/g, "").split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim()) { flush(); continue; }
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^(#{1,3})\s+(.*)$/))) { flush(); const lvl = Math.min(3, m[1].length); out.push({ object: "block", type: `heading_${lvl}`, [`heading_${lvl}`]: { rich_text: richText(m[2]) } }); }
    else if ((m = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/))) { flush(); out.push({ object: "block", type: "to_do", to_do: { rich_text: richText(m[2]), checked: m[1] !== " " } }); }
    else if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) { flush(); out.push({ object: "block", type: "bulleted_list_item", bulleted_list_item: { rich_text: richText(m[1]) } }); }
    else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) { flush(); out.push({ object: "block", type: "numbered_list_item", numbered_list_item: { rich_text: richText(m[1]) } }); }
    else if ((m = line.match(/^>\s?(.*)$/))) { flush(); out.push({ object: "block", type: "quote", quote: { rich_text: richText(m[1]) } }); }
    else if (/^(-{3,}|\*{3,})$/.test(line.trim())) { flush(); out.push({ object: "block", type: "divider", divider: {} }); }
    else para.push(line.trim());
  }
  flush();
  return out;
}
