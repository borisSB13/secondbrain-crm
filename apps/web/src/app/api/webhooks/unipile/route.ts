import { getDb } from "@/lib/db";
import { verifyWebhook } from "@/lib/outreach/unipile";
import { onReply, onConnected, onBounce, onOutOfOffice } from "@/lib/outreach/engine";

export const dynamic = "force-dynamic";
const MAX = 512 * 1024;

/**
 * Webhooks Unipile : signature vérifiée (UNIPILE_WEBHOOK_SECRET), livraison dédoublonnée dans outreach_inbox,
 * réponse 2xx immédiate puis traitement. Événements : nouveau message LinkedIn ou email (réponse, rebond, absence),
 * nouvelle relation (invitation acceptée), état des comptes.
 */
export async function POST(req: Request) {
  const secret = process.env.UNIPILE_WEBHOOK_SECRET ?? "";
  if (!secret || secret === "-" || secret.toLowerCase() === "none") return new Response("webhook non configuré", { status: 503 });
  const len = Number(req.headers.get("content-length") ?? 0); if (len > MAX) return new Response("trop gros", { status: 413 });
  const raw = await req.text(); if (raw.length > MAX) return new Response("trop gros", { status: 413 });
  const sig = req.headers.get("x-unipile-signature") ?? req.headers.get("x-signature") ?? req.headers.get("x-webhook-signature");
  // secret partagé : en-tête X-Webhook-Secret, ou paramètre ?token= dans l'adresse (le tableau de bord Unipile ne propose pas d'en-têtes)
  const shared = req.headers.get("x-webhook-secret") ?? req.headers.get("x-secret") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? new URL(req.url).searchParams.get("token");
  if (!verifyWebhook(raw, sig, secret, shared)) return new Response("signature invalide", { status: 401 });
  let body: Record<string, unknown>; try { body = JSON.parse(raw); } catch { return new Response("JSON invalide", { status: 400 }); }
  const kind = String(body.event ?? body.type ?? body.object ?? "");
  const id = String(body.event_id ?? body.id ?? body.message_id ?? body.tracking_id ?? "") || `${kind}-${Date.now()}`;
  const db = getDb();
  try { await db.outreachInbox.create({ data: { id: `${kind}:${id}`.slice(0, 180), kind, payload: body as object } }); } catch { return Response.json({ ok: true, duplicate: true }); }
  // traitement après la réponse (rapide : une lecture + quelques écritures)
  try { await handle(kind, body); await db.outreachInbox.update({ where: { id: `${kind}:${id}`.slice(0, 180) }, data: { processedAt: new Date() } }); }
  catch (e) { await db.outreachInbox.update({ where: { id: `${kind}:${id}`.slice(0, 180) }, data: { error: (e as Error).message.slice(0, 500) } }).catch(() => {}); }
  return Response.json({ ok: true });
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
async function handle(kind: string, b: Record<string, unknown>) {
  const db = getDb(); const k = kind.toLowerCase();
  const accountId = str(b.account_id);
  // notification du lien de connexion hébergé : { status: "CREATION_SUCCESS", account_id, name: "CODE:canal" }
  const hostedName = str(b.name); const hostedId = str(b.account_id ?? (b as { account?: { id?: string } }).account?.id);
  if (/^(BL|PM|LO):(linkedin|email)$/.test(hostedName) && hostedId) {
    const [ownerCode, channel] = hostedName.split(":"); const ok = /CREATION_SUCCESS|RECONNECTED|OK/i.test(str(b.status)) || k === "account.add" || k === "account.reconnect" || !str(b.status);
    await db.outreachAccount.upsert({ where: { ownerCode_channel: { ownerCode, channel } }, create: { ownerCode, channel, providerAccountId: hostedId, status: ok ? "connected" : "disconnected", connectedAt: ok ? new Date() : null, rampStart: new Date() }, update: { providerAccountId: hostedId, status: ok ? "connected" : "disconnected", connectedAt: ok ? new Date() : undefined, lastError: ok ? "" : `connexion : ${str(b.status) || kind}` } });
    return;
  }
  if (k.startsWith("account")) {
    // account.status.running / account.unlocked → connecté ; account.status.disconnected, errored, degraded, partial, account.locked → déconnecté
    const status = str(b.status ?? (b as { account?: { status?: string } }).account?.status).toUpperCase();
    const up = /\.(running|unlocked|reconnect)$/.test(k) || (!/\.(disconnected|errored|degraded|partial|locked|remove)$/.test(k) && /OK|CONNECTED|CREATION_SUCCESS/.test(status));
    const id = accountId || str((b as { account?: { id?: string } }).account?.id);
    if (id) await db.outreachAccount.updateMany({ where: { providerAccountId: id }, data: { status: up ? "connected" : "disconnected", lastError: up ? "" : `état Unipile : ${kind}${status ? " · " + status : ""}` } });
    return;
  }
  if (k.includes("relation") || k === "new_relation") {
    const providerId = str(b.user_provider_id ?? b.provider_id ?? (b as { user?: { provider_id?: string } }).user?.provider_id); const url = str(b.user_public_identifier ?? b.public_identifier ?? (b as { user?: { public_identifier?: string } }).user?.public_identifier);
    if (!providerId && !url) return;
    const slug = url.replace(/^https?:\/\/(www\.)?linkedin\.com\/in\//i, "").replace(/[/?#].*$/, "").trim();
    const ps = slug ? await db.outreachProspect.findMany({ where: { state: { in: ["active", "task", "paused"] }, inviteSentAt: { not: null }, contact: { linkedinUrl: { contains: slug, mode: "insensitive" } } }, select: { id: true, contactId: true } }) : [];
    for (const p of ps) await onConnected(p.id);
    // hors campaign : rappel de note vocale dans Chasse › Voice note, pour le propriétaire du compte LinkedIn qui a reçu l'acceptation
    const acc = accountId ? await db.outreachAccount.findFirst({ where: { providerAccountId: accountId, channel: "linkedin" } }) : null;
    if (acc && !ps.length) {
      const name = str(b.user_full_name ?? b.full_name ?? b.name ?? (b as { user?: { name?: string } }).user?.name) || [str(b.user_first_name ?? b.first_name), str(b.user_last_name ?? b.last_name)].filter(Boolean).join(" ");
      const headline = str(b.user_headline ?? b.headline ?? (b as { user?: { headline?: string } }).user?.headline).slice(0, 200);
      const linkedinUrl = slug ? `https://www.linkedin.com/in/${slug}` : "";
      const contact = slug ? await db.contact.findFirst({ where: { linkedinUrl: { contains: slug, mode: "insensitive" }, deletedAt: null }, select: { id: true } }) : null;
      await db.outreachConnection.upsert({ where: { ownerCode_linkedinUrl: { ownerCode: acc.ownerCode, linkedinUrl: linkedinUrl || `id:${providerId}` } }, create: { ownerCode: acc.ownerCode, providerId, name, headline, linkedinUrl: linkedinUrl || `id:${providerId}`, contactId: contact?.id ?? null }, update: { name: name || undefined, headline: headline || undefined, contactId: contact?.id ?? undefined } });
    }
    return;
  }
  if (k.includes("message") || k === "message_received") {
    const chatId = str(b.chat_id); const senderId = str(b.sender_id ?? (b as { sender?: { attendee_provider_id?: string } }).sender?.attendee_provider_id); const text = str(b.message ?? b.text);
    const url = str((b as { sender?: { attendee_profile_url?: string } }).sender?.attendee_profile_url);
    const isSelf = (b as { is_sender?: number; sender_is_self?: boolean }).is_sender === 1 || (b as { sender_is_self?: boolean }).sender_is_self === true; if (isSelf) return;
    const p = await db.outreachProspect.findFirst({ where: { state: { in: ["active", "task", "paused"] }, OR: [...(chatId ? [{ providerChatId: chatId }] : []), ...(url ? [{ contact: { linkedinUrl: { contains: url.replace(/^https?:\/\/(www\.)?linkedin\.com\/in\//i, "").replace(/\/$/, ""), mode: "insensitive" as const } } }] : [])] }, select: { id: true } });
    if (p) { await onConnected(p.id); await onReply(p.id, { channel: "linkedin", excerpt: text }); }
    void senderId; return;
  }
  if (k.includes("mail") || k === "mail_received") {
    const from = str((b as { from_attendee?: { identifier?: string } }).from_attendee?.identifier ?? b.from ?? b.sender);
    const subject = str(b.subject); const text = str(b.body_plain ?? b.body ?? b.snippet).slice(0, 2000);
    const threadId = str(b.thread_id); const inReplyTo = str(b.in_reply_to);
    if (!from) return;
    const p = await db.outreachProspect.findFirst({ where: { state: { in: ["active", "task", "paused"] }, OR: [...(threadId ? [{ providerThreadId: threadId }] : []), ...(inReplyTo ? [{ sends: { some: { providerMessageId: inReplyTo } } }] : []), { contact: { email: { equals: from, mode: "insensitive" as const } } }] }, select: { id: true } });
    if (!p) return;
    const lower = `${subject}\n${text}`.toLowerCase();
    if (/mailer-daemon|undeliver|delivery (status|failure)|address rejected|does not exist|550 /.test(lower)) { await onBounce(p.id); return; }
    if (/out of (the )?office|absence|automatic reply|auto-?reply|on leave|away from|congés|abwesen|ausser haus|fuera de la oficina/.test(lower)) { const m = lower.match(/(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?/); let until: Date | null = null; if (m) { const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : new Date().getFullYear(); const d = new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[1]))); if (d.getTime() > Date.now() && d.getTime() - Date.now() < 120 * 86400000) until = d; } await onOutOfOffice(p.id, until); return; }
    await onReply(p.id, { channel: "email", excerpt: text.slice(0, 300) });
  }
}
