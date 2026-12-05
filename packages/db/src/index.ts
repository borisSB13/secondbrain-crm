import { PrismaClient } from "./generated/client";
import { PrismaPg } from "@prisma/adapter-pg";

export * from "./generated/client";
export { Prisma } from "./generated/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export function createPrisma(connectionString = process.env.DATABASE_URL): PrismaClient {
  if (!connectionString) throw new Error("DATABASE_URL manquante");
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({ adapter });
}

/** Client partagé, créé à la première utilisation (singleton, survit au HMR de Next.js). */
export function getDb(): PrismaClient {
  if (!globalForPrisma.prisma) globalForPrisma.prisma = createPrisma();
  return globalForPrisma.prisma;
}
