import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Unipile (API v2) : envoi d'emails, d'invitations, de messages et d'InMails LinkedIn, lien de connexion hébergé,
 * liste des comptes. Clé API et DSN dans l'environnement (UNIPILE_API_KEY, UNIPILE_DSN) : sans clé, le module reste en
 * mode essai (aucun envoi réel). Les chemins suivent la documentation v2 (https://developer.unipile.com) ; à vérifier
 * sur le compte réel avant la première campaign en production.
 */
const isSet = (v: string | undefined) => !!v && v !== "-" && v.toLowerCase() !== "none";
export const unipileConfigured = (): boolean => isSet(process.env.UNIPILE_API_KEY) && isSet(process.env.UNIPILE_DSN);
const base = () => { const d = (process.env.UNIPILE_DSN ?? "").replace(/\/+$/, ""); return /^https?:\/\//.test(d) ? d : `https://${d}`; };

export class UnipileError extends Error { constructor(message: string, public status = 0, public body = "") { super(message); } }

async function call<T>(path: string, init: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  if (!unipileConfigured()) throw new UnipileError("Unipile non configuré (UNIPILE_API_KEY, UNIPILE_DSN)");
  const headers: Record<string, string> = { "X-API-KEY": process.env.UNIPILE_API_KEY!, accept: "application/json" };
  let body: BodyInit | undefined;
  if (init.form) body = init.form; else if (init.body !== undefined) { headers["content-type"] = "application/json"; body = JSON.stringify(init.body); }
  const r = await fetch(`${base()}/api/v1${path}`, { method: init.method ?? (body ? "POST" : "GET"), headers, body, signal: AbortSignal.timeout(30_000) });
  const text = await r.text();
  if (!r.ok) throw new UnipileError(`Unipile ${r.status} sur ${path}`, r.status, text.slice(0, 500));
  try { return JSON.parse(text) as T; } catch { return {} as T; }
}

export type UnipileAccount = { id: string; name?: string; type?: string; sources?: { id?: string; status?: string }[]; connection_params?: Record<string, unknown> };
/** Comptes connectés sur le compte Unipile. */
export async function listAccounts(): Promise<UnipileAccount[]> { const r = await call<{ items?: UnipileAccount[] }>("/accounts"); return r.items ?? []; }

/** Lien de connexion hébergé (LinkedIn ou boîte mail) : l'utilisateur termine la connexion chez Unipile. */
export async function hostedAuthLink(p: { providers: ("LINKEDIN" | "GOOGLE" | "MICROSOFT" | "MAIL")[]; name: string; successUrl: string; failureUrl: string; notifyUrl?: string; reconnectAccountId?: string }): Promise<string> {
  const expires = new Date(Date.now() + 3600_000).toISOString();
  const body: Record<string, unknown> = { type: p.reconnectAccountId ? "reconnect" : "create", providers: p.providers, api_url: base(), expiresOn: expires, name: p.name, success_redirect_url: p.successUrl, failure_redirect_url: p.failureUrl };
  if (p.notifyUrl) body.notify_url = p.notifyUrl; if (p.reconnectAccountId) body.reconnect_account = p.reconnectAccountId;
  const r = await call<{ url?: string }>("/hosted/accounts/link", { body });
  if (!r.url) throw new UnipileError("Unipile : pas de lien de connexion renvoyé");
  return r.url;
}

/** Email (HTML + texte) ; `replyTo` = identifiant du message auquel répondre (même fil). */
export async function sendEmail(p: { accountId: string; to: { address: string; name?: string }; subject: string; html: string; text: string; replyTo?: string | null; from?: { address: string; name?: string } }): Promise<{ id: string; threadId?: string }> {
  const form = new FormData();
  form.set("account_id", p.accountId); form.set("to", JSON.stringify([{ identifier: p.to.address, display_name: p.to.name ?? "" }]));
  form.set("subject", p.subject); form.set("body", p.html); form.set("body_plain", p.text);
  if (p.from) form.set("from", JSON.stringify({ identifier: p.from.address, display_name: p.from.name ?? "" }));
  if (p.replyTo) form.set("reply_to", p.replyTo);
  const r = await call<{ id?: string; tracking_id?: string; provider_id?: string; thread_id?: string }>("/emails", { form });
  return { id: r.provider_id ?? r.tracking_id ?? r.id ?? "", threadId: r.thread_id };
}
/** Identifiant Unipile d'un profil LinkedIn à partir de son URL publique. */
export async function linkedinProfile(accountId: string, linkedinUrl: string): Promise<{ providerId: string; memberId?: string; connected: boolean }> {
  const slug = linkedinUrl.replace(/^https?:\/\/(www\.)?linkedin\.com\/in\//i, "").replace(/[/?#].*$/, "").trim();
  if (!slug) throw new UnipileError("URL LinkedIn vide");
  const r = await call<{ provider_id?: string; member_urn?: string; network_distance?: string; is_relationship?: boolean }>(`/users/${encodeURIComponent(slug)}?account_id=${encodeURIComponent(accountId)}`);
  return { providerId: r.provider_id ?? slug, memberId: r.member_urn, connected: r.is_relationship === true || r.network_distance === "FIRST_DEGREE" || r.network_distance === "DISTANCE_1" };
}
/** Invitation LinkedIn avec message (300 caractères max). */
export async function sendInvitation(p: { accountId: string; providerId: string; message: string }): Promise<{ id: string }> {
  const r = await call<{ invitation_id?: string; object?: string }>("/users/invite", { body: { account_id: p.accountId, provider_id: p.providerId, message: p.message.slice(0, 300) } });
  return { id: r.invitation_id ?? "" };
}
/** Message LinkedIn (relation existante) ou InMail (`inmail: true`). */
export async function sendLinkedinMessage(p: { accountId: string; providerId: string; text: string; inmail?: boolean; subject?: string }): Promise<{ id: string; chatId?: string }> {
  const body: Record<string, unknown> = { account_id: p.accountId, attendees_ids: [p.providerId], text: p.text };
  if (p.inmail) body.linkedin = { api: "classic", inmail: true, ...(p.subject ? { subject: p.subject } : {}) };
  const r = await call<{ chat_id?: string; message_id?: string }>("/chats", { body });
  return { id: r.message_id ?? "", chatId: r.chat_id };
}

/**
 * Vérification d'une livraison de webhook : soit l'en-tête personnalisé `X-Webhook-Secret` configuré chez Unipile
 * (valeur égale au secret), soit une signature HMAC-SHA256 du corps brut (`x-unipile-signature`), en hex ou base64.
 */
export function verifyWebhook(rawBody: string, signature: string | null, secret: string, sharedHeader: string | null = null): boolean {
  if (!secret) return false;
  const same = (x: string, y: string) => { const a = Buffer.from(x), b = Buffer.from(y); return a.length === b.length && timingSafeEqual(a, b); };
  if (sharedHeader && same(sharedHeader.trim(), secret)) return true;
  if (!signature) return false;
  const sig = signature.replace(/^sha256=/i, "").trim();
  const hex = createHmac("sha256", secret).update(rawBody).digest("hex"), b64 = createHmac("sha256", secret).update(rawBody).digest("base64");
  return same(sig, hex) || same(sig, b64);
}
