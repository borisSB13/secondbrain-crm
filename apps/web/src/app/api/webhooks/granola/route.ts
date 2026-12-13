import { NextResponse } from "next/server";
import { after } from "next/server";
import { verifyStandardWebhook } from "@/lib/webhooks";
import { handleNoteEvent } from "@/lib/admin/granola";

export const dynamic = "force-dynamic";

/**
 * Webhook Granola (Standard Webhooks) : `note.generated` / `note.edited` → lecture de la note avec la clé
 * d'un utilisateur, puis RDV automatique ou proposition. Signature HMAC-SHA256 vérifiée avec
 * GRANOLA_WEBHOOK_SECRET (`whsec_…`, affiché une seule fois à la création du webhook dans Granola).
 * Réponse immédiate (Granola attend 2xx sous 15 s), traitement après la réponse.
 */
export async function POST(req: Request) {
  const secret = (process.env.GRANOLA_WEBHOOK_SECRET ?? "").trim();
  if (!secret || secret === "none" || secret === "-") return NextResponse.json({ error: "webhook non configuré" }, { status: 503 });
  const body = await req.text();
  if (body.length > 64 * 1024) return NextResponse.json({ error: "trop volumineux" }, { status: 413 });
  if (!verifyStandardWebhook(secret, req.headers.get("webhook-id") ?? "", req.headers.get("webhook-timestamp") ?? "", req.headers.get("webhook-signature") ?? "", body)) return NextResponse.json({ error: "signature invalide" }, { status: 401 });
  let ev: { event_type?: string; note_id?: string };
  try { ev = JSON.parse(body) as typeof ev; } catch { return NextResponse.json({ error: "JSON invalide" }, { status: 400 }); }
  const noteId = String(ev.note_id ?? ""), type = String(ev.event_type ?? "");
  if (!/^not_[A-Za-z0-9]{6,40}$/.test(noteId)) return NextResponse.json({ ok: true, ignored: "note_id" });
  if (type === "note.generated" || type === "note.access_granted") after(() => handleNoteEvent(noteId, "generated").catch(() => {}));
  else if (type === "note.edited") after(() => handleNoteEvent(noteId, "edited").catch(() => {}));
  return NextResponse.json({ ok: true });
}
