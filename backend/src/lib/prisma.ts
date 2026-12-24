import { PrismaClient } from "@prisma/client";
import { env } from "../config/env.js";

const globalForPrisma = globalThis as unknown as { __hajriPrisma?: PrismaClient };

export const prisma =
  globalForPrisma.__hajriPrisma ??
  new PrismaClient({
    datasources: {
      db: { url: env.databaseUrl },
    },
    log: env.isProduction ? ["error", "warn"] : ["warn", "error"],
  });

if (!env.isProduction) {
  globalForPrisma.__hajriPrisma = prisma;
}

/** Retries a lightweight DB query to ride out Neon Free scale-to-zero wakeups. */
export async function checkDatabaseHealth(retries = 2): Promise<{ ok: boolean; latencyMs: number }> {
  const start = Date.now();
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return { ok: true, latencyMs: Date.now() - start };
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
      }
    }
  }
  console.error("Database health check failed:", lastError);
  return { ok: false, latencyMs: Date.now() - start };
}

export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
}
