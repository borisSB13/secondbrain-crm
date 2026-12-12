import type { APIRequestContext } from "@playwright/test";

export type IndexContact = { id: string; fn: string; ln: string; a: string; an: string; kp: boolean; te: string; em: string; li: string; cl: string[]; badTe: boolean };
export type IndexAccount = { id: string; n: string; nc: number };

/** Lit l'index contacts exposé par l'app (même source que l'écran Contacts). */
export async function contactsIndex(request: APIRequestContext): Promise<IndexContact[]> {
  const r = await request.get("/api/contacts/index");
  if (!r.ok()) throw new Error(`index contacts: HTTP ${r.status()}`);
  return (await r.json()).rows;
}
export async function accountsIndex(request: APIRequestContext): Promise<IndexAccount[]> {
  const r = await request.get("/api/accounts/index");
  if (!r.ok()) throw new Error(`index comptes: HTTP ${r.status()}`);
  return (await r.json()).rows;
}

/** Un compte ayant au moins `min` contacts, et ses contacts. */
export async function accountWithContacts(request: APIRequestContext, min = 2) {
  const [accounts, contacts] = await Promise.all([accountsIndex(request), contactsIndex(request)]);
  const acc = accounts.filter((a) => a.nc >= min).sort((a, b) => b.nc - a.nc)[0];
  if (!acc) throw new Error(`aucun compte avec ${min} contacts`);
  return { account: acc, contacts: contacts.filter((c) => c.a === acc.id) };
}
