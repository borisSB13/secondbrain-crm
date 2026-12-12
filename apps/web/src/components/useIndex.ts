"use client";
import useSWR from "swr";

const fetcher = (url: string) => fetch(url, { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });

/** Index complet (contacts ou comptes) mis en cache côté client, rafraîchi toutes les 15 s. */
export function useIndex<T>(url: string) {
  const { data, error, isLoading, mutate } = useSWR<{ rows: T[]; at: number }>(url, fetcher, { refreshInterval: 15_000, revalidateOnFocus: true, keepPreviousData: true });
  return { rows: data?.rows ?? [], error, isLoading, mutate };
}

/** Compte les valeurs d'un champ pour alimenter les filtres. */
export function countBy<T>(rows: T[], get: (r: T) => string | string[] | undefined): { value: string; label: string; count: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) { const v = get(r); for (const x of Array.isArray(v) ? v : [v ?? ""]) m.set(x, (m.get(x) ?? 0) + 1); }
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "fr")).map(([value, count]) => ({ value, label: value || "(vide)", count }));
}
