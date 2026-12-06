/**
 * Client Blob Storage : AZURE_STORAGE_CONNECTION_STRING (clé de compte, mise dans le Key Vault par le Bicep)
 * ou AZURE_STORAGE_ACCOUNT + identité managée (DefaultAzureCredential). Null si rien n'est configuré (mode local).
 */
export async function blobService() {
  const conn = process.env.AZURE_STORAGE_CONNECTION_STRING;
  const account = process.env.AZURE_STORAGE_ACCOUNT;
  if (!conn && !account) return null;
  const { BlobServiceClient } = await import("@azure/storage-blob");
  if (conn) return BlobServiceClient.fromConnectionString(conn);
  const { DefaultAzureCredential } = await import("@azure/identity");
  return new BlobServiceClient(`https://${account}.blob.core.windows.net`, new DefaultAzureCredential());
}
