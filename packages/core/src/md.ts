/**
 * Markdown minimal et sûr pour les notes de RDV : titres (#, ##, ###), listes à puces et numérotées,
 * cases à cocher, citations, paragraphes ; en ligne : **gras**, _italique_ / *italique*, `code`, liens [texte](https://…).
 * Pas de HTML brut : tout le texte est rendu tel quel par le composant React.
 */
export type MdInline = { t: "text"; v: string } | { t: "b"; v: string } | { t: "i"; v: string } | { t: "code"; v: string } | { t: "a"; v: string; href: string };
export type MdBlock =
  | { t: "h"; level: 1 | 2 | 3; inl: MdInline[] }
  | { t: "p"; inl: MdInline[] }
  | { t: "ul"; items: { inl: MdInline[]; task?: boolean; done?: boolean }[] }
  | { t: "ol"; items: { inl: MdInline[] }[] }
  | { t: "quote"; inl: MdInline[] }
  | { t: "hr" };

const SAFE_HREF = /^(https?:\/\/|mailto:|tel:)/i;

export function mdInline(s: string): MdInline[] {
  const out: MdInline[] = [];
  const re = /(\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])|(?<!\w)_(?!\s)(.+?)(?<!\s)_(?!\w))/g;
  let last = 0; let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ t: "text", v: s.slice(last, m.index) });
    if (m[2] !== undefined) out.push({ t: "b", v: m[2] });
    else if (m[3] !== undefined) out.push({ t: "code", v: m[3] });
    else if (m[4] !== undefined) out.push(SAFE_HREF.test(m[5]) ? { t: "a", v: m[4], href: m[5] } : { t: "text", v: m[4] });
    else out.push({ t: "i", v: (m[6] ?? m[7]) as string });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ t: "text", v: s.slice(last) });
  return out;
}

export function mdParse(src: string): MdBlock[] {
  const lines = (src ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks: MdBlock[] = [];
  let para: string[] = [];
  const flush = () => { if (para.length) { blocks.push({ t: "p", inl: mdInline(para.join(" ")) }); para = []; } };
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim()) { flush(); continue; }
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^(#{1,3})\s+(.*)$/))) { flush(); blocks.push({ t: "h", level: m[1].length as 1 | 2 | 3, inl: mdInline(m[2]) }); continue; }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) { flush(); blocks.push({ t: "hr" }); continue; }
    if ((m = line.match(/^\s*>\s?(.*)$/))) { flush(); const prev = blocks[blocks.length - 1]; if (prev?.t === "quote") prev.inl.push({ t: "text", v: " " }, ...mdInline(m[1])); else blocks.push({ t: "quote", inl: mdInline(m[1]) }); continue; }
    if ((m = line.match(/^\s*[-*•]\s+(?:\[([ xX])\]\s+)?(.*)$/))) {
      flush();
      const item = m[1] !== undefined ? { inl: mdInline(m[2]), task: true, done: m[1] !== " " } : { inl: mdInline(m[2]) };
      const prev = blocks[blocks.length - 1];
      if (prev?.t === "ul") prev.items.push(item); else blocks.push({ t: "ul", items: [item] });
      continue;
    }
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
      flush(); const prev = blocks[blocks.length - 1];
      if (prev?.t === "ol") prev.items.push({ inl: mdInline(m[1]) }); else blocks.push({ t: "ol", items: [{ inl: mdInline(m[1]) }] });
      continue;
    }
    para.push(line.trim());
  }
  flush();
  return blocks;
}

/** Texte brut d'un Markdown (aperçu, recherche, prompts IA) : balises retirées, lignes jointes. */
export function mdPlain(src: string, max = 0): string {
  const txt = (src ?? "").replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/^\s*#{1,3}\s+/, "").replace(/^\s*>\s?/, "").replace(/^\s*[-*•]\s+(\[[ xX]\]\s+)?/, "").replace(/^\s*\d+[.)]\s+/, "").replace(/\*\*(.+?)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim()).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  return max && txt.length > max ? txt.slice(0, max - 1).trimEnd() + "…" : txt;
}

/** Coche / décoche la n-ième case à cocher d'un Markdown (n à partir de 0). Renvoie le texte inchangé si absente. */
export function mdToggleTask(src: string, n: number, done: boolean): string {
  let k = -1;
  return (src ?? "").split("\n").map((l) => { const m = l.match(/^(\s*[-*•]\s+)\[([ xX])\](\s+.*)$/); if (!m) return l; k++; return k === n ? `${m[1]}[${done ? "x" : " "}]${m[3]}` : l; }).join("\n");
}

/** Fichier .md d'une note : titre, méta, brief puis corps. */
export function mdExport(n: { title: string; date: string; account: string; participants: string[]; author: string; brief: string; body: string }): string {
  const L = [`# ${n.title || "Note de RDV"}`, "", `${n.date} · ${n.account}${n.participants.length ? " · " + n.participants.join(", ") : ""}${n.author ? " · " + n.author : ""}`, ""];
  if (n.brief.trim()) L.push(n.brief.trim(), "");
  L.push((isHtmlNote(n.body) ? htmlToMd(n.body) : n.body).trim(), "");
  return L.join("\n");
}

/* ---------- Notes HTML (éditeur WYSIWYG) ---------- */
/**
 * Depuis l'éditeur WYSIWYG, le corps d'une note est stocké en HTML (sous-ensemble produit par Tiptap : titres, paragraphes,
 * listes, cases à cocher, gras, italique, citations, liens). Les notes plus anciennes restent en Markdown : isHtmlNote() les distingue.
 */
export const isHtmlNote = (src: string): boolean => /^\s*<(p|h[1-6]|ul|ol|blockquote|hr|div)\b/i.test(src ?? "");

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
export const htmlEscape = (s: string): string => s.replace(/[&<>"]/g, (c) => ESC[c]);
const UNESC: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export const htmlUnescape = (s: string): string => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => (e[0] === "#" ? String.fromCodePoint(parseInt(e[1] === "x" || e[1] === "X" ? e.slice(2) : e.slice(1), e[1] === "x" || e[1] === "X" ? 16 : 10)) : UNESC[e.toLowerCase()] ?? m));

function inlHtml(inl: MdInline[]): string {
  return inl.map((x) => x.t === "b" ? `<strong>${htmlEscape(x.v)}</strong>` : x.t === "i" ? `<em>${htmlEscape(x.v)}</em>` : x.t === "code" ? `<code>${htmlEscape(x.v)}</code>` : x.t === "a" ? `<a href="${htmlEscape(x.href)}" target="_blank" rel="noopener noreferrer">${htmlEscape(x.v)}</a>` : htmlEscape(x.v)).join("");
}
/** Convertit une note Markdown (ancien format) en HTML pour l'éditeur WYSIWYG. */
export function mdToHtml(src: string): string {
  if (!src?.trim()) return "";
  return mdParse(src).map((b) => {
    if (b.t === "h") return `<h${b.level + 1}>${inlHtml(b.inl)}</h${b.level + 1}>`;
    if (b.t === "p") return `<p>${inlHtml(b.inl)}</p>`;
    if (b.t === "quote") return `<blockquote><p>${inlHtml(b.inl)}</p></blockquote>`;
    if (b.t === "hr") return "<hr>";
    if (b.t === "ol") return `<ol>${b.items.map((it) => `<li><p>${inlHtml(it.inl)}</p></li>`).join("")}</ol>`;
    if (b.items.some((it) => it.task)) return `<ul data-type="taskList">${b.items.map((it) => `<li data-checked="${it.done ? "true" : "false"}" data-type="taskItem"><label><input type="checkbox"${it.done ? ' checked="checked"' : ""}><span></span></label><div><p>${inlHtml(it.inl)}</p></div></li>`).join("")}</ul>`;
    return `<ul>${b.items.map((it) => `<li><p>${inlHtml(it.inl)}</p></li>`).join("")}</ul>`;
  }).join("");
}

/** Texte brut d'une note HTML (aperçu, titre par défaut, prompts IA). */
export function htmlPlain(src: string, max = 0): string {
  const txt = htmlUnescape((src ?? "").replace(/<(br|\/p|\/li|\/h[1-6]|\/div|\/blockquote|\/tr)\b[^>]*>/gi, " ").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
  return max && txt.length > max ? txt.slice(0, max - 1).trimEnd() + "…" : txt;
}
/** Texte brut d'une note, quel que soit son format (HTML ou Markdown). */
export const notePlain = (src: string, max = 0): string => (isHtmlNote(src) ? htmlPlain(src, max) : mdPlain(src, max));

/** Coche / décoche la n-ième case d'une note HTML (n à partir de 0, dans l'ordre du document). */
export function htmlToggleTask(src: string, n: number, done: boolean): string {
  let k = -1;
  return (src ?? "").replace(/<li\b[^>]*data-type="taskItem"[^>]*>\s*<label>\s*<input\b[^>]*>/gi, (li) => {
    k++;
    if (k !== n) return li;
    let out = /data-checked="[^"]*"/.test(li) ? li.replace(/data-checked="[^"]*"/, `data-checked="${done}"`) : li.replace("<li", `<li data-checked="${done}"`);
    out = out.replace(/<input\b[^>]*>/i, done ? '<input type="checkbox" checked="checked">' : '<input type="checkbox">');
    return out;
  });
}
/** Coche / décoche la n-ième case d'une note (HTML ou Markdown). */
export const noteToggleTask = (src: string, n: number, done: boolean): string => (isHtmlNote(src) ? htmlToggleTask(src, n, done) : mdToggleTask(src, n, done));

/** Markdown d'une note HTML (export .md). Titres, listes, cases, gras, italique, code, liens, citations. */
export function htmlToMd(src: string): string {
  const s = src ?? "";
  const re = /<\/?([a-z0-9]+)\b([^>]*)>|[^<]+/gi;
  const out: string[] = []; const stack: { tag: string; attrs: string }[] = [];
  let line = ""; let listStack: { kind: "ul" | "ol" | "task"; n: number }[] = [];
  const flush = () => { out.push(line.replace(/\s+$/, "")); line = ""; };
  const attr = (a: string, name: string) => a.match(new RegExp(`${name}="([^"]*)"`, "i"))?.[1] ?? "";
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (!m[1]) { line += htmlUnescape(m[0].replace(/\s+/g, " ")); continue; }
    const tag = m[1].toLowerCase(); const closing = m[0][1] === "/"; const attrs = m[2] ?? "";
    if (!closing) {
      if (/^h[1-6]$/.test(tag)) { if (line.trim()) flush(); line = "#".repeat(Math.max(2, Math.min(4, +tag[1]))) + " "; }
      else if (tag === "p") { const inBlock = stack.some((x) => x.tag === "li" || x.tag === "blockquote"); if (!inBlock && line.trim()) flush(); }
      else if (tag === "ul" || tag === "ol") { if (line.trim()) flush(); listStack.push({ kind: attr(attrs, "data-type") === "taskList" ? "task" : tag, n: 0 }); }
      else if (tag === "li") {
        if (line.trim()) flush();
        const l = listStack[listStack.length - 1] ?? { kind: "ul" as const, n: 0 }; l.n++;
        const pad = "  ".repeat(Math.max(0, listStack.length - 1));
        line = pad + (l.kind === "ol" ? `${l.n}. ` : l.kind === "task" ? `- [${attr(attrs, "data-checked") === "true" ? "x" : " "}] ` : "- ");
      }
      else if (tag === "blockquote") { if (line.trim()) flush(); line = "> "; }
      else if (tag === "br") line += "\n";
      else if (tag === "hr") { if (line.trim()) flush(); out.push("---"); }
      else if (tag === "strong" || tag === "b") line += "**";
      else if (tag === "em" || tag === "i") line += "_";
      else if (tag === "code") line += "`";
      else if (tag === "a") line += "[";
      else if (tag === "input" || tag === "span" || tag === "label" || tag === "div") { /* structure taskItem */ }
      if (tag !== "br" && tag !== "hr" && tag !== "input") stack.push({ tag, attrs });
    } else {
      let i = stack.length - 1; while (i >= 0 && stack[i].tag !== tag) i--;
      const opened = i >= 0 ? stack.splice(i)[0] : null;
      if (/^h[1-6]$/.test(tag) || tag === "p" && !stack.some((x) => x.tag === "li") || tag === "li" || tag === "blockquote") { if (line.trim()) flush(); if (/^h[1-6]$/.test(tag) || tag === "blockquote") out.push(""); }
      else if (tag === "ul" || tag === "ol") { listStack.pop(); if (!listStack.length) out.push(""); }
      else if (tag === "strong" || tag === "b") line += "**";
      else if (tag === "em" || tag === "i") line += "_";
      else if (tag === "code") line += "`";
      else if (tag === "a") line += `](${attr(opened?.attrs ?? "", "href")})`;
      else if (tag === "p" && stack.some((x) => x.tag === "li")) line += " ";
    }
  }
  if (line.trim()) flush();
  return out.join("\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
