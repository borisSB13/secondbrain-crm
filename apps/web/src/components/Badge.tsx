import { badgeStyle } from "@/lib/format";

export type BadgeItem = { value: string; label: string; color: string };

/** Pastille colorée pour un statut / canal / catégorie. */
export function Badge({ value, list, className = "" }: { value: string; list?: BadgeItem[]; className?: string }) {
  if (!value) return <span className={`text-zinc-400 ${className}`}>—</span>;
  const it = list?.find((x) => x.value === value);
  return (
    <span className={`inline-block max-w-full truncate rounded-full px-2 py-0.5 text-[10.5px] font-medium ${className}`} style={badgeStyle(it?.color)} title={it?.label ?? value}>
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
