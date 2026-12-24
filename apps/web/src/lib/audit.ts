import "server-only";
import { getDb } from "./db";
import { touchIndex } from "./indexCache";
import type { Prisma } from "@sbcrm/db";

/** Journalise une modification (sert à « Annuler la dernière action » dans Admin). */
export async function audit(tx: Prisma.TransactionClient, p: { userCode: string; entity: string; entityId: string; action: string; before?: unknown; after?: unknown; batchId?: string }) {
  touchIndex();
  await tx.auditLog.create({ data: { userCode: p.userCode, entity: p.entity, entityId: p.entityId, action: p.action, before: (p.before ?? undefined) as Prisma.InputJsonValue | undefined, after: (p.after ?? undefined) as Prisma.InputJsonValue | undefined, batchId: p.batchId } });
}

export class ConflictError extends Error { constructor() { super("Cette fiche a été modifiée entre-temps. Rechargez la page avant de réessayer."); } }

export { getDb };
