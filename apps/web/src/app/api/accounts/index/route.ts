import { accountsIndex, type AccountRow } from "@/lib/queries/accounts";
import { apiUser, unauthorized } from "@/lib/me";
import { indexResponse } from "@/lib/indexCache";

export const dynamic = "force-dynamic";

/** Valeurs par défaut omises sur le fil (rétablies par useIndex) ; `s` (texte de recherche) est recalculé côté client. */
const DEFAULTS: Partial<AccountRow> = { r: "", co: "", o: "", t: false, d: false, st: "", ind: "", crm: "", nba: "", rfp: "", em: null, sa: null, stub: false, nc: 0, nkp: 0, nix: 0, rdv: 0, touched: 0, last: "", lastSrc: "", np: 0, s: "" };

/** Index compact de tous les comptes, filtré côté client (mis en cache serveur, 304 si inchangé). */
export async function GET(req: Request) {
  if (!(await apiUser())) return unauthorized();
  return indexResponse(req, "accounts", async () => (await accountsIndex()).map((r) => ({ ...r, s: "" })), DEFAULTS);
}
