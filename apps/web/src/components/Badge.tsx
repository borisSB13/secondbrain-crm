import { colorOf } from "@/lib/format";

export type BadgeItem = { value: string; label: string; color: string };

/** Pastille colorée pour un statut / canal / catégorie. */
export function Badge({ value, list, className = "" }: { value: string; list?: BadgeItem[]; className?: string }) {
  if (!value) return <span className={`text-zinc-400 ${className}`}>—</span>;
  const it = list?.find((x) => x.value === value);
  const bg = colorOf(it?.color);
  const light = ["s-grey", "s-amber", ""].includes(it?.color ?? "");
  return (
    <span className={`inline-block max-w-full truncate rounded px-1.5 py-0.5 text-xs font-medium ${className}`} style={{ background: bg, color: light ? "#1a2433" : "#fff" }} title={it?.label ?? value}>
      {it?.label ?? value}
    </span>
  );
}

export function Star({ on, onClick, title = "Key people" }: { on: boolean; onClick?: () => void; title?: string }) {
  return (
    <button type="button" onClick={onClick} title={title} aria-pressed={on} className={`text-base leading-none ${on ? "text-amber-500" : "text-zinc-300 hover:text-amber-400"} ${onClick ? "cursor-pointer" : "cursor-default"}`}>
      {on ? "★" : "☆"}
    </button>
  );
}
