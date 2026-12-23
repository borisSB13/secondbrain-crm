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
const MAX_BODY = 64 * 1024;
/** Identifiants de webhooks déjà traités (fenêtre de signature : 5 min) : un rejeu d'une requête capturée est ignoré. */
const seen = new Map<string, number>();
function seenWebhook(id: string): boolean {
  const now = Date.now();
  for (const [k, t] of seen) if (now - t > 10 * 60 * 1000) seen.delete(k);
  if (!id) return false;
  if (seen.has(id)) return true;
  seen.set(id, now); return false;
}

export async function POST(req: Request) {
  const secret = (process.env.GRANOLA_WEBHOOK_SECRET ?? "").trim();
  if (!secret || secret === "none" || secret === "-") return NextResponse.json({ error: "webhook non configuré" }, { status: 503 });
  // Taille annoncée vérifiée avant de lire le corps (et relue après : l'en-tête peut mentir).
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return NextResponse.json({ error: "trop volumineux" }, { status: 413 });
  const body = await req.text();
  if (body.length > MAX_BODY) return NextResponse.json({ error: "trop volumineux" }, { status: 413 });
  const id = req.headers.get("webhook-id") ?? "";
  if (!verifyStandardWebhook(secret, id, req.headers.get("webhook-timestamp") ?? "", req.headers.get("webhook-signature") ?? "", body)) return NextResponse.json({ error: "signature invalide" }, { status: 401 });
  if (seenWebhook(id)) return NextResponse.json({ ok: true, ignored: "rejeu" });
  let ev: { event_type?: string; note_id?: string };
  try { ev = JSON.parse(body) as typeof ev; } catch { return NextResponse.json({ error: "JSON invalide" }, { status: 400 }); }
  const noteId = String(ev.note_id ?? ""), type = String(ev.event_type ?? "");
  if (!/^not_[A-Za-z0-9]{6,40}$/.test(noteId)) return NextResponse.json({ ok: true, ignored: "note_id" });
  if (type === "note.generated" || type === "note.access_granted") after(() => handleNoteEvent(noteId, "generated").catch(() => {}));
  else if (type === "note.edited") after(() => handleNoteEvent(noteId, "edited").catch(() => {}));
  return NextResponse.json({ ok: true });
}
