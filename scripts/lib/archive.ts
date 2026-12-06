import { mkdir, copyFile } from "node:fs/promises";
import path from "node:path";
import { blobService } from "./blob";

/**
 * Archive un fichier : Blob Storage si AZURE_STORAGE_CONNECTION_STRING ou AZURE_STORAGE_ACCOUNT est défini,
 * sinon ./data/<container>/ en local. Retourne l'URL ou le chemin.
 */
export async function archiveFile(localPath: string, container: string, blobName: string): Promise<string> {
  const svc = await blobService();
  if (svc) {
    const c = svc.getContainerClient(container);
    await c.createIfNotExists();
    const blob = c.getBlockBlobClient(blobName);
    await blob.uploadFile(localPath);
    return blob.url;
  }
  const dir = path.resolve(process.cwd(), "data", container, path.dirname(blobName));
  await mkdir(dir, { recursive: true });
  const dest = path.join(dir, path.basename(blobName));
  await copyFile(localPath, dest);
  return dest;
}

/** Téléverse un buffer (photo base64 de l'export). */
export async function archiveBuffer(buf: Buffer, container: string, blobName: string, contentType: string): Promise<string> {
  const svc = await blobService();
  if (svc) {
    const c = svc.getContainerClient(container);
    await c.createIfNotExists();
    const blob = c.getBlockBlobClient(blobName);
    await blob.uploadData(buf, { blobHTTPHeaders: { blobContentType: contentType } });
    return blob.url;
  }
  const { writeFile } = await import("node:fs/promises");
  const dir = path.resolve(process.cwd(), "data", container, path.dirname(blobName));
  await mkdir(dir, { recursive: true });
  const dest = path.join(dir, path.basename(blobName));
  await writeFile(dest, buf);
  return dest;
}
