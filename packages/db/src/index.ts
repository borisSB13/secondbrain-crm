import { PrismaClient } from "./generated/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

export * from "./generated/client.js";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export function createPrisma(connectionString = process.env.DATABASE_URL): PrismaClient {
  if (!connectionString) throw new Error("DATABASE_URL manquante");
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({ adapter });
}

/** Client partagé (singleton en dev pour survivre au HMR de Next.js). */
export const prisma: PrismaClient = globalForPrisma.prisma ?? createPrisma();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
