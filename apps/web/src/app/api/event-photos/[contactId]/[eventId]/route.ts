import { getDb } from "@/lib/db";
import { readPhoto } from "@/lib/photos";
import { photoWindow } from "@sbcrm/core";

export const dynamic = "force-dynamic";

/** Vignette d'un participant, servie seulement pendant la fenêtre d'affichage de l'évènement. */
export async function GET(_req: Request, ctx: { params: Promise<{ contactId: string; eventId: string }> }) {
  const { contactId, eventId } = await ctx.params;
  const p = await getDb().eventPhoto.findUnique({ where: { contactId_eventId: { contactId, eventId } }, include: { event: true } });
  if (!p) return new Response("", { status: 404 });
  const now = Date.now(); const win = photoWindow(p.event.dateFrom?.toISOString().slice(0, 10) ?? null, p.event.dateTo?.toISOString().slice(0, 10) ?? null);
  if ((win && (now < win.from || now > win.to)) || (p.expiresAt && p.expiresAt.getTime() < now)) return new Response("", { status: 404 });
  const img = await readPhoto(p.blobUrl); if (!img) return new Response("", { status: 404 });
  return new Response(new Uint8Array(img.buf), { headers: { "content-type": img.contentType, "cache-control": "private, max-age=300" } });
}
