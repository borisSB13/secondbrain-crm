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
  L.push(n.body.trim(), "");
  return L.join("\n");
}
