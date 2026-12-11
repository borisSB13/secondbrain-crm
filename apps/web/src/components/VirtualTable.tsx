"use client";
import { useRef, type ReactNode } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";

export type Column<T> = { key: string; header: ReactNode; width: string; cell: (r: T) => ReactNode; className?: string };

/** Tableau virtualisé (lignes fixes) pour des listes de plusieurs milliers d'éléments. */
export default function VirtualTable<T>({ rows, columns, rowKey, rowHeight = 40, height = "calc(100vh - 230px)", onRowClick }: { rows: T[]; columns: Column<T>[]; rowKey: (r: T) => string; rowHeight?: number; height?: string; onRowClick?: (r: T) => void }) {
  const parentRef = useRef<HTMLDivElement>(null);
  const v = useVirtualizer({ count: rows.length, getScrollElement: () => parentRef.current, estimateSize: () => rowHeight, overscan: 12 });
  const grid = columns.map((c) => c.width).join(" ");
  return (
    <div className="overflow-hidden rounded-[10px] border border-[var(--line)] bg-white">
      <div className="grid bg-[var(--navy)] px-2 text-[11px] font-medium text-white" style={{ gridTemplateColumns: grid }}>
        {columns.map((c) => <div key={c.key} className={`truncate px-1 py-2 ${c.className ?? ""}`}>{c.header}</div>)}
      </div>
      <div ref={parentRef} className="overflow-auto" style={{ height }}>
        <div style={{ height: v.getTotalSize(), position: "relative" }}>
          {v.getVirtualItems().map((it) => {
            const r = rows[it.index];
            return (
              <div key={rowKey(r)} role="row" onClick={onRowClick ? () => onRowClick(r) : undefined}
                className={`absolute left-0 grid w-full items-center border-b border-[var(--line)] px-2 text-sm hover:bg-[#f7fafc] ${onRowClick ? "cursor-pointer" : ""}`}
                style={{ transform: `translateY(${it.start}px)`, height: it.size, gridTemplateColumns: grid }}>
                {columns.map((c) => <div key={c.key} className={`min-w-0 truncate px-1 ${c.className ?? ""}`}>{c.cell(r)}</div>)}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
