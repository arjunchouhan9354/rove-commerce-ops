import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";

/** One PrismaClient per process: it holds the connection pool. */
export function createPrisma(databaseUrl: string): PrismaClient {
  const adapter = new PrismaPg({ connectionString: databaseUrl });
  return new PrismaClient({
    adapter,
    // Prisma's defaults (2 s to get a connection, 5 s for the whole transaction) are tight when
    // several requests queue for the same stock row: the last one in line waits for all the others.
    // Found by the concurrent-removals test: 2 of 8 requests failed with a 500 instead of waiting.
    transactionOptions: { maxWait: 10_000, timeout: 20_000 },
  });
}

export type { PrismaClient };
