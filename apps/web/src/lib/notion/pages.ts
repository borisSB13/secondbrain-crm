import "server-only";

/**
 * Lecture du texte d'une page Notion (fiche compte ou note de réunion) pour les prompts IA.
 * Sans NOTION_TOKEN, rien n'est lu : les prompts reçoivent « aucune ». La synchronisation
 * complète (liste des notes, rattachements) arrive à l'étape (e) ; ce lecteur est réutilisé.
 */
export type NotionPageText = { title: string; text: string };

const API = "https://api.notion.com/v1";
const VERSION = "2022-06-28";
const CACHE_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; v: NotionPageText }>();

export function notionReadAvailable(): boolean {
  return Boolean((process.env.NOTION_TOKEN ?? "").trim());
}

function pageIdOf(urlOrId: string): string {
  const m = String(urlOrId).match(/([0-9a-f]{32})(?:[?#].*)?$/i) ?? String(urlOrId).match(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
  const h = (m?.[1] ?? "").replace(/-/g, "").toLowerCase();
  return h.length === 32 ? `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` : "";
}

async function notionGet(path: string): Promise<Record<string, unknown>> {
  const r = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${process.env.NOTION_TOKEN!.trim()}`, "Notion-Version": VERSION }, cache: "no-store" });
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    const err = new Error(`Notion HTTP ${r.status}${body ? " : " + body.slice(0, 160) : ""}`) as Error & { status?: number };
    err.status = r.status;
    throw err;
  }
  return (await r.json()) as Record<string, unknown>;
}

type RichText = { plain_text?: string }[];
const rt = (v: unknown): string => (Array.isArray(v) ? (v as RichText).map((t) => t.plain_text ?? "").join("") : "");

/** Titre d'une page : première propriété de type title. */
function titleOf(page: Record<string, unknown>): string {
  const props = (page.properties ?? {}) as Record<string, { type?: string; title?: RichText }>;
  for (const p of Object.values(props)) if (p?.type === "title") return rt(p.title).trim();
  return "";
}

/** Blocs → texte brut, avec une descente dans les blocs enfants (listes imbriquées, toggles). */
async function blocksText(blockId: string, depth: number, budget: { chars: number }): Promise<string> {
  const lines: string[] = [];
  let cursor: string | undefined;
  do {
    const r = await notionGet(`/blocks/${blockId}/children?page_size=100${cursor ? "&start_cursor=" + cursor : ""}`);
    for (const b of (r.results as Record<string, unknown>[]) ?? []) {
      const type = b.type as string;
      const data = (b[type] ?? {}) as Record<string, unknown>;
      let line = rt(data.rich_text);
      if (type === "to_do") line = (data.checked ? "[x] " : "[ ] ") + line;
      else if (type.startsWith("heading")) line = "## " + line;
      else if (type === "bulleted_list_item" || type === "numbered_list_item") line = "- " + line;
      else if (type === "child_page") line = "# " + String((data.title as string) ?? "");
      else if (type === "table_row") line = ((data.cells as RichText[]) ?? []).map(rt).join(" | ");
      if (line.trim()) lines.push(line);
      budget.chars -= line.length;
      if (budget.chars <= 0) return lines.join("\n");
      if (b.has_children && depth < 3 && type !== "child_page" && type !== "child_database") {
        const sub = await blocksText(b.id as string, depth + 1, budget);
        if (sub) lines.push(sub.split("\n").map((l) => "  " + l).join("\n"));
        if (budget.chars <= 0) return lines.join("\n");
      }
    }
    cursor = r.has_more ? (r.next_cursor as string) : undefined;
  } while (cursor);
  return lines.join("\n");
}

/** Lit au plus `max` pages, chacune tronquée à `per` caractères (comme `aisNotionText`). Les pages illisibles donnent un texte d'erreur, sans bloquer. */
export async function readNotionPages(urls: string[], max: number, per: number): Promise<NotionPageText[]> {
  if (!notionReadAvailable()) return [];
  const out: NotionPageText[] = [];
  for (const u of urls.slice(0, max)) {
    const id = pageIdOf(u);
    if (!id) continue;
    const hit = cache.get(id);
    if (hit && Date.now() - hit.at < CACHE_MS) { out.push({ title: hit.v.title, text: clip(hit.v.text, per) }); continue; }
    try {
      const page = await notionGet(`/pages/${id}`);
      const text = await blocksText(id, 0, { chars: Math.max(per, 6000) });
      const v = { title: titleOf(page), text };
      cache.set(id, { at: Date.now(), v });
      out.push({ title: v.title, text: clip(text, per) });
    } catch (e) {
      const err = e as Error & { status?: number };
      out.push({ title: "", text: "(note illisible : " + err.message + ")" });
      if (err.status === 429) break;
    }
  }
  return out;
}

const clip = (t: string, n: number) => (t.length > n ? t.slice(0, n) + "…" : t);
