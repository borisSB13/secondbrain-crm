import type { APIRequestContext } from "@playwright/test";

export type IndexContact = { id: string; fn: string; ln: string; a: string; an: string; ao: string; kp: boolean; te: string; em: string; li: string; cl: string[]; badTe: boolean };
export type IndexAccount = { id: string; n: string; nc: number };

/** Les index omettent les champs égaux à leur valeur par défaut (`d`) : on les rétablit comme le fait useIndex. */
function inflate<T>(p: { rows: Partial<T>[]; d: Partial<T> }): T[] {
  const arr = Object.keys(p.d).filter((k) => Array.isArray((p.d as Record<string, unknown>)[k]));
  return p.rows.map((r) => { const o = { ...p.d, ...r } as Record<string, unknown>; for (const k of arr) if (!(k in r)) o[k] = []; return o as T; });
}
/** Lit l'index contacts exposé par l'app (même source que l'écran Contacts). */
export async function contactsIndex(request: APIRequestContext): Promise<IndexContact[]> {
  const r = await request.get("/api/contacts/index");
  if (!r.ok()) throw new Error(`index contacts: HTTP ${r.status()}`);
  return inflate<IndexContact>(await r.json());
}
export async function accountsIndex(request: APIRequestContext): Promise<IndexAccount[]> {
  const r = await request.get("/api/accounts/index");
  if (!r.ok()) throw new Error(`index comptes: HTTP ${r.status()}`);
  return inflate<IndexAccount>(await r.json());
}

/** Un compte ayant au moins `min` contacts, et ses contacts. */
export async function accountWithContacts(request: APIRequestContext, min = 2) {
  const [accounts, contacts] = await Promise.all([accountsIndex(request), contactsIndex(request)]);
  const acc = accounts.filter((a) => a.nc >= min).sort((a, b) => b.nc - a.nc)[0];
  if (!acc) throw new Error(`aucun compte avec ${min} contacts`);
  return { account: acc, contacts: contacts.filter((c) => c.a === acc.id) };
}
