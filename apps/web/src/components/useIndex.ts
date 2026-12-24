"use client";
import useSWR from "swr";
import { norm } from "@sbcrm/core";

type Payload<T> = { rows: Partial<T>[]; d: Partial<T>; at: number };
/** Texte de recherche recalculé côté client (même recette que le serveur) pour ne pas le transporter. */
const DERIVED: Record<string, (r: Record<string, unknown>) => void> = {
  "/api/contacts/index": (r) => { r.s = norm([r.fn, r.ln, r.em, r.ti, r.an, r.ci].filter(Boolean).join(" ")); },
  "/api/accounts/index": (r) => { r.s = norm(`${r.n} ${r.co} ${r.ind} ${r.crm} ${r.nba} ${r.rfp}`); },
};

/** Les champs égaux à leur valeur par défaut sont omis sur le fil : on les rétablit ici (tableaux neufs pour chaque ligne). */
function inflate<T>(url: string, p: Payload<T>): { rows: T[]; at: number } {
  const d = p.d ?? {}; const arr = Object.keys(d).filter((k) => Array.isArray((d as Record<string, unknown>)[k])); const derive = DERIVED[url];
  const rows = p.rows.map((r) => {
    const o = { ...d, ...r } as Record<string, unknown>;
    for (const k of arr) if (!(k in r)) o[k] = [];
    derive?.(o);
    return o as T;
  });
  return { rows, at: p.at };
}

/** `no-cache` : le navigateur revalide avec l'ETag et réutilise le corps en cache sur 304. */
const fetcher = <T,>(url: string) => fetch(url, { cache: "no-cache" }).then(async (r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return inflate<T>(url, await r.json()); });

/** Index complet (contacts ou comptes) mis en cache côté client, rafraîchi toutes les 60 s et au retour sur l'onglet. */
export function useIndex<T>(url: string) {
  const { data, error, isLoading, mutate } = useSWR<{ rows: T[]; at: number }>(url, (u: string) => fetcher<T>(u), { refreshInterval: 60_000, revalidateOnFocus: true, keepPreviousData: true });
  return { rows: data?.rows ?? [], error, isLoading, mutate };
}

/** Compte les valeurs d'un champ pour alimenter les filtres. */
export function countBy<T>(rows: T[], get: (r: T) => string | string[] | undefined): { value: string; label: string; count: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) { const v = get(r); for (const x of Array.isArray(v) ? v : [v ?? ""]) m.set(x, (m.get(x) ?? 0) + 1); }
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "fr")).map(([value, count]) => ({ value, label: value || "(vide)", count }));
}
