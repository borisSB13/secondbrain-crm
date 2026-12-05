/** Normalisation pour la recherche : minuscules, sans accents, espaces réduits. */
export function norm(s: unknown): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function fullName(c: { firstName?: string; lastName?: string }): string {
  return [c.firstName, c.lastName].filter(Boolean).join(" ").trim();
}

/** Clé d'une page Notion à partir de son URL (32 hex à la fin), préfixée par « p ». */
export function notionPageKey(url: string): string {
  const m = String(url ?? "").match(/([0-9a-f]{32})(?:[?#].*)?$/i);
  return m ? "p" + m[1].toLowerCase() : "";
}
