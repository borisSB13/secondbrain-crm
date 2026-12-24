import { contactsIndex, type ContactRow } from "@/lib/queries/contacts";
import { apiUser, unauthorized } from "@/lib/me";
import { indexResponse } from "@/lib/indexCache";

export const dynamic = "force-dynamic";

/** Valeurs par défaut omises sur le fil (rétablies par useIndex) ; `s` (texte de recherche) est recalculé côté client. */
const DEFAULTS: Partial<ContactRow> = { ti: "", st: "", jc: "", ap: "", q: "", co: "", ci: "", cp: "", kp: false, ev: [], te: "", em: "", li: "", ind: "", badTe: false, badEm: false, mgr: null, ao: "", cl: [], imp: null, last: "", lastSrc: "", nix: 0, s: "" };

/** Index compact de tous les contacts, filtré côté client (mis en cache serveur, 304 si inchangé). */
export async function GET(req: Request) {
  if (!(await apiUser())) return unauthorized();
  return indexResponse(req, "contacts", async () => (await contactsIndex()).map((r) => ({ ...r, s: "" })), DEFAULTS);
}
