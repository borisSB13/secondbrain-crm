import "server-only";

/**
 * Client FullEnrich (API v2, https://docs.fullenrich.com) : crédits restants, lancement d'un enrichissement
 * (email pro ou mobile) et lecture du résultat. Clé d'équipe dans FULLENRICH_API_KEY (Key Vault en prod).
 * Coût indicatif : 1 crédit par email trouvé, 10 par mobile ; rien n'est facturé sans résultat.
 */
const BASE = "https://app.fullenrich.com/api/v2";
export type EnrichKind = "em" | "te";
export type FeStatus = "CREATED" | "IN_PROGRESS" | "CANCELED" | "CREDITS_INSUFFICIENT" | "FINISHED" | "RATE_LIMIT" | "UNKNOWN";
export type FeEmail = { email: string; status: string };
export type FePhone = { number: string; region?: string; line_type?: string; line_status?: string };
export type FeResult = {
  id: string; status: FeStatus; cost?: { credits: number };
  data?: { contact_info?: { most_probable_work_email?: FeEmail | null; most_probable_personal_email?: FeEmail | null; most_probable_phone?: FePhone | null; work_emails?: FeEmail[]; personal_emails?: FeEmail[]; phones?: FePhone[] } }[];
};
export type FeInput = { first_name: string; last_name: string; domain?: string; company_name?: string; linkedin_url?: string; enrich_fields: ("contact.work_emails" | "contact.phones" | "contact.personal_emails")[]; custom?: Record<string, string> };

export class FeError extends Error { constructor(message: string, public code = "", public status = 0) { super(message); } }

const key = () => (process.env.FULLENRICH_API_KEY ?? "").trim();
export const feEnabled = (): boolean => !!key();

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  if (!key()) throw new FeError("FULLENRICH_API_KEY non configurée", "error.api.key");
  const r = await fetch(`${BASE}${path}`, { method, headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json", Accept: "application/json" }, body: body ? JSON.stringify(body) : undefined, cache: "no-store", signal: AbortSignal.timeout(20000) });
  const txt = await r.text();
  let j: unknown = null; try { j = txt ? JSON.parse(txt) : null; } catch { /* réponse non JSON */ }
  if (!r.ok) {
    const e = (j ?? {}) as { code?: string; message?: string };
    if (r.status === 400 && e.code === "error.enrichment.in_progress") return j as T; // résultat pas encore prêt : traité par l'appelant
    throw new FeError(e.message || `FullEnrich : erreur ${r.status}`, e.code ?? "", r.status);
  }
  return j as T;
}

/** Crédits restants sur la clé (null si clé absente ou API injoignable). */
export async function feCredits(): Promise<{ balance: number } | { error: string }> {
  if (!feEnabled()) return { error: "FULLENRICH_API_KEY non configurée" };
  try { const r = await call<{ balance: number }>("GET", "/account/credits"); return { balance: Number(r.balance ?? 0) }; }
  catch (e) { return { error: e instanceof Error ? e.message : "FullEnrich injoignable" }; }
}

/** Lance l'enrichissement d'un contact. Renvoie l'identifiant à interroger ensuite. */
export async function feStart(name: string, input: FeInput): Promise<string> {
  const r = await call<{ enrichment_id: string }>("POST", "/contact/enrich/bulk", { name, data: [input] });
  if (!r?.enrichment_id) throw new FeError("FullEnrich : réponse sans identifiant");
  return r.enrichment_id;
}

/** Résultat d'un enrichissement ; `ready` false tant que FullEnrich travaille (réessayer dans ~30 s). */
export async function feResult(id: string): Promise<{ ready: false } | { ready: true; result: FeResult }> {
  const r = await call<FeResult | { code?: string }>("GET", `/contact/enrich/bulk/${encodeURIComponent(id)}`);
  if (!r || !("status" in r)) return { ready: false };
  if (r.status === "CREATED" || r.status === "IN_PROGRESS") return { ready: false };
  return { ready: true, result: r };
}

/** Valeur retenue d'un résultat : email pro le plus probable (déliverable / haute probabilité / catch-all) ou mobile le plus probable. */
export function fePick(result: FeResult, kind: EnrichKind): { value: string; detail: string } | null {
  const ci = result.data?.[0]?.contact_info;
  if (!ci) return null;
  if (kind === "em") {
    const ok = new Set(["DELIVERABLE", "HIGH_PROBABILITY", "CATCH_ALL", "UNVERIFIED"]);
    const cands = [ci.most_probable_work_email, ...(ci.work_emails ?? [])].filter((e): e is FeEmail => !!e?.email && ok.has(String(e.status).toUpperCase()));
    return cands[0] ? { value: cands[0].email.trim().toLowerCase(), detail: String(cands[0].status).toLowerCase() } : null;
  }
  const p = ci.most_probable_phone ?? (ci.phones ?? []).find((x) => x?.number && String(x.line_type ?? "").toUpperCase() === "MOBILE" && String(x.line_status ?? "ACTIVE").toUpperCase() !== "INACTIVE") ?? null;
  return p?.number ? { value: p.number.trim(), detail: [p.line_type, p.line_status].filter(Boolean).join(" ").toLowerCase() } : null;
}

/** Domaine email « d'entreprise » (hors webmails) à partir d'une adresse. */
const FREE = new Set(["gmail.com", "yahoo.com", "yahoo.fr", "hotmail.com", "hotmail.fr", "outlook.com", "outlook.fr", "live.com", "live.fr", "icloud.com", "me.com", "orange.fr", "wanadoo.fr", "free.fr", "sfr.fr", "laposte.net", "proton.me", "protonmail.com", "gmx.com", "gmx.fr", "aol.com", "msn.com"]);
export function companyDomain(email: string): string {
  const d = (email ?? "").trim().toLowerCase().split("@")[1] ?? "";
  return d && !FREE.has(d) ? d : "";
}
