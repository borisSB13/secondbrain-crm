"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getMe } from "@/lib/me";
import { feEnabled, feStart, feResult, fePick, companyDomain, FeError, type EnrichKind } from "@/lib/fullenrich";

/**
 * Enrichissement FullEnrich d'un contact (email pro ou mobile), lancé avec l'étincelle ✦ du bandeau contact.
 * État par champ dans contacts.enrich_meta : { em|te: { st: pending|found|none|err|badrepeat, id, at, v, d, cost } }.
 * Un email signalé faux bloque la recherche d'email (pour ne pas repayer de crédits).
 */
export type EnrichMeta = Partial<Record<EnrichKind, { st: "pending" | "found" | "none" | "err" | "badrepeat"; id?: string; at?: string; v?: string; d?: string; cost?: number; by?: string; err?: string }>>;
export type EnrichResult = { ok: true; state: "pending" | "found" | "none"; value?: string; written?: boolean; detail?: string } | { ok: false; error: string };

const meta = (m: unknown): EnrichMeta => (m && typeof m === "object" ? (m as EnrichMeta) : {});
const LABEL: Record<EnrichKind, string> = { em: "email", te: "mobile" };

/** Lance la recherche (ou renvoie l'état en cours). */
export async function enrichContact(contactId: string, kind: EnrichKind): Promise<EnrichResult> {
  if (!feEnabled()) return { ok: false, error: "FullEnrich : clé API non configurée (FULLENRICH_API_KEY)." };
  const me = await getMe(); const db = getDb();
  const c = await db.contact.findUnique({ where: { id: contactId }, include: { account: { select: { name: true } } } });
  if (!c || c.deletedAt) return { ok: false, error: "Contact introuvable" };
  if (!c.firstName.trim() || !c.lastName.trim()) return { ok: false, error: "Prénom et nom requis pour FullEnrich." };
  if (kind === "em" && c.email && c.badEmails.includes(c.email)) return { ok: false, error: "Email signalé faux : recherche bloquée pour ne pas repayer de crédits. Retirez le signalement pour relancer." };
  const m = meta(c.enrichMeta);
  const cur = m[kind];
  if (cur?.st === "pending" && cur.id) return enrichPoll(contactId, kind);
  // Domaine : email du contact, sinon domaine le plus fréquent chez ses collègues du compte.
  let domain = companyDomain(c.email);
  if (!domain) {
    const mates = await db.contact.findMany({ where: { accountId: c.accountId, deletedAt: null, email: { not: "" } }, select: { email: true }, take: 200 });
    const n = new Map<string, number>();
    for (const x of mates) { const d = companyDomain(x.email); if (d) n.set(d, (n.get(d) ?? 0) + 1); }
    domain = [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
  }
  const li = /linkedin\.com\//i.test(c.linkedinUrl) ? c.linkedinUrl.trim() : "";
  if (!domain && !c.account.name && !li) return { ok: false, error: "Il faut un email, un compte ou un profil LinkedIn pour lancer FullEnrich." };
  try {
    const id = await feStart(`CRM · ${c.firstName} ${c.lastName} · ${LABEL[kind]}`, {
      first_name: c.firstName.trim(), last_name: c.lastName.trim(), domain: domain || undefined, company_name: c.account.name || undefined, linkedin_url: li || undefined,
      enrich_fields: [kind === "em" ? "contact.work_emails" : "contact.phones"], custom: { contact: contactId, kind },
    });
    const next: EnrichMeta = { ...m, [kind]: { st: "pending", id, at: new Date().toISOString(), by: me } };
    await db.contact.update({ where: { id: contactId }, data: { enrichMeta: next } });
    return { ok: true, state: "pending" };
  } catch (e) {
    const msg = e instanceof FeError && e.status === 402 ? "FullEnrich : crédits insuffisants." : e instanceof Error ? e.message : "FullEnrich injoignable";
    await db.contact.update({ where: { id: contactId }, data: { enrichMeta: { ...m, [kind]: { st: "err", at: new Date().toISOString(), err: msg.slice(0, 200) } } } });
    return { ok: false, error: msg };
  }
}

/** Interroge le résultat ; écrit la valeur trouvée dans la fiche si le champ est vide (sinon elle est proposée). */
export async function enrichPoll(contactId: string, kind: EnrichKind): Promise<EnrichResult> {
  const me = await getMe(); const db = getDb();
  const c = await db.contact.findUnique({ where: { id: contactId } });
  if (!c) return { ok: false, error: "Contact introuvable" };
  const m = meta(c.enrichMeta); const cur = m[kind];
  if (!cur || cur.st !== "pending" || !cur.id) return cur?.st === "found" ? { ok: true, state: "found", value: cur.v, detail: cur.d } : cur?.st === "none" ? { ok: true, state: "none" } : { ok: false, error: "Aucune recherche en cours" };
  try {
    const r = await feResult(cur.id);
    if (!r.ready) return { ok: true, state: "pending" };
    const res = r.result;
    if (res.status === "CREDITS_INSUFFICIENT") { await db.contact.update({ where: { id: contactId }, data: { enrichMeta: { ...m, [kind]: { st: "err", at: new Date().toISOString(), err: "crédits insuffisants" } } } }); return { ok: false, error: "FullEnrich : crédits insuffisants." }; }
    const pick = fePick(res, kind);
    const at = new Date().toISOString();
    if (!pick) { await db.contact.update({ where: { id: contactId }, data: { enrichMeta: { ...m, [kind]: { st: "none", at, id: cur.id, by: me, cost: res.cost?.credits ?? 0 } } } }); revalidate(contactId); return { ok: true, state: "none" }; }
    const field = kind === "em" ? "email" : "phone";
    const current = kind === "em" ? c.email : c.phone;
    const write = !current.trim() || (kind === "te" && !c.phone2.trim() && current.trim() !== pick.value);
    const target = !current.trim() ? field : kind === "te" ? "phone2" : null;
    const data: Record<string, unknown> = { enrichMeta: { ...m, [kind]: { st: "found", at, id: cur.id, v: pick.value, d: pick.detail, by: me, cost: res.cost?.credits ?? 0 } } };
    if (write && target) data[target] = pick.value;
    await db.$transaction(async (tx) => {
      await tx.contact.update({ where: { id: contactId }, data: { ...data, version: { increment: 1 } } });
      await audit(tx, { userCode: me, entity: "contact", entityId: contactId, action: "update", before: { [field]: current }, after: { ...(write && target ? { [target]: pick.value } : {}), fullenrich: pick } });
    });
    revalidate(contactId);
    return { ok: true, state: "found", value: pick.value, written: write && !!target, detail: target === "phone2" ? "écrit en tél. secondaire" : pick.detail };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "FullEnrich injoignable" }; }
}

function revalidate(id: string) { revalidatePath("/contacts"); revalidatePath(`/contacts/${id}`); }
