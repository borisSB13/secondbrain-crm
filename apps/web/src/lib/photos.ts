import "server-only";

/**
 * Photos des participants (vignettes JPEG 160 px, < 60 Ko).
 * En local : la donnée est gardée telle quelle (data URL) dans event_photos.blob_url.
 * Sur Azure (AZURE_STORAGE_ACCOUNT défini) : téléversée dans le conteneur « event-photos », l'URL du blob est stockée.
 */
const CONTAINER = "event-photos";

export function parseDataUrl(dataUrl: string): { buf: Buffer; contentType: string } | null {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m || dataUrl.length > 80_000) return null;
  return { buf: Buffer.from(m[2], "base64"), contentType: m[1] };
}

export async function storePhoto(dataUrl: string, blobName: string): Promise<string> {
  const p = parseDataUrl(dataUrl); if (!p) throw new Error("Image invalide (JPEG/PNG/WebP, 60 Ko max)");
  const account = process.env.AZURE_STORAGE_ACCOUNT;
  if (!account) return dataUrl;
  const { BlobServiceClient } = await import("@azure/storage-blob"); const { DefaultAzureCredential } = await import("@azure/identity");
  const svc = new BlobServiceClient(`https://${account}.blob.core.windows.net`, new DefaultAzureCredential());
  const cont = svc.getContainerClient(CONTAINER); await cont.createIfNotExists();
  const blob = cont.getBlockBlobClient(blobName);
  await blob.uploadData(p.buf, { blobHTTPHeaders: { blobContentType: p.contentType } });
  return blob.url;
}

export async function readPhoto(ref: string): Promise<{ buf: Buffer; contentType: string } | null> {
  if (ref.startsWith("data:")) return parseDataUrl(ref);
  const account = process.env.AZURE_STORAGE_ACCOUNT; if (!account) return null;
  const { BlobServiceClient } = await import("@azure/storage-blob"); const { DefaultAzureCredential } = await import("@azure/identity");
  const svc = new BlobServiceClient(`https://${account}.blob.core.windows.net`, new DefaultAzureCredential());
  const name = decodeURIComponent(new URL(ref).pathname.split("/").slice(2).join("/"));
  const blob = svc.getContainerClient(CONTAINER).getBlockBlobClient(name);
  const r = await blob.download();
  const chunks: Buffer[] = []; for await (const ch of r.readableStreamBody ?? []) chunks.push(Buffer.from(ch));
  return { buf: Buffer.concat(chunks), contentType: r.contentType ?? "image/jpeg" };
}

export async function deletePhotoBlob(ref: string): Promise<void> {
  if (ref.startsWith("data:")) return;
  const account = process.env.AZURE_STORAGE_ACCOUNT; if (!account) return;
  const { BlobServiceClient } = await import("@azure/storage-blob"); const { DefaultAzureCredential } = await import("@azure/identity");
  const svc = new BlobServiceClient(`https://${account}.blob.core.windows.net`, new DefaultAzureCredential());
  const name = decodeURIComponent(new URL(ref).pathname.split("/").slice(2).join("/"));
  await svc.getContainerClient(CONTAINER).getBlockBlobClient(name).deleteIfExists();
}
