/** Helpers d'affichage, utilisables côté client et serveur. */
export function fmtDate(iso: string | Date | null | undefined): string {
  if (!iso) return "";
  const s = typeof iso === "string" ? iso : iso.toISOString();
  const [y, m, d] = s.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export function relDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = new Date(iso.slice(0, 10) + "T00:00:00Z").getTime();
  const days = Math.round((Date.now() - t) / 86_400_000);
  if (days === 0) return "aujourd'hui";
  if (days === 1) return "hier";
  if (days < 0) return `dans ${-days} j`;
  if (days < 30) return `il y a ${days} j`;
  if (days < 365) return `il y a ${Math.round(days / 30)} mois`;
  return `il y a ${Math.round(days / 365)} an${days >= 730 ? "s" : ""}`;
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export const OWNER_NAME: Record<string, string> = { BL: "Boris", PM: "Paul" };
export function ownerName(code: string | null | undefined): string {
  return code ? OWNER_NAME[code] ?? code : "";
}

/** Couleurs des pastilles (classes de l'ancienne app → teinte). */
export const PALETTE: Record<string, string> = {
  "s-grey": "#C3CCD8", "s-navy": "#22456E", "s-amber": "#E8A33D", "s-green": "#2FA47C", "s-solid": "#1B8F6A",
  "s-red": "#D64545", "s-teal": "#2BA3A3", "s-purple": "#8E6AC8",
};
export function colorOf(cls: string | undefined): string {
  return (cls && PALETTE[cls]) || "#C3CCD8";
}

/** Pastilles pastel de l'artifact d'origine : fond clair + texte foncé par classe de couleur. */
export const BADGE: Record<string, { bg: string; fg: string }> = {
  "s-grey": { bg: "#EEF1F5", fg: "#6B7A90" }, "s-navy": { bg: "#E7EDF5", fg: "#183455" }, "s-amber": { bg: "#FBF3E4", fg: "#9A6614" },
  "s-green": { bg: "#E4F6EF", fg: "#2FA47C" }, "s-solid": { bg: "#4CC197", fg: "#183455" }, "s-red": { bg: "#FBEAEA", fg: "#D9534F" },
  "s-teal": { bg: "#E3F4F0", fg: "#2D9E8A" }, "s-purple": { bg: "#F1EAF8", fg: "#7B5EA7" }, "s-orange": { bg: "#FDE9D9", fg: "#B8500B" },
};
export function badgeStyle(cls: string | undefined): { background: string; color: string } {
  const b = (cls && BADGE[cls]) || BADGE["s-grey"];
  return { background: b.bg, color: b.fg };
}

export function initials(first: string, last: string): string {
  return ((first[0] ?? "") + (last[0] ?? "")).toUpperCase();
}
