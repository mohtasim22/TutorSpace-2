import "server-only";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "@/generated/prisma/client";

// In dev, Next.js reloads files often; keep one client instead of opening a new pool each time.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// Booking, paying and cancelling wait for the class lock when others hold it. Prisma's default
// limit (5 seconds for a whole transaction) can run out while queuing at a busy moment, so
// transactions get more time. A transaction that is not waiting still finishes in milliseconds.
export const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 15_000 };

function createClient() {
  const adapter = new PrismaNeon({ connectionString: process.env.DATABASE_URL });
  return new PrismaClient({ adapter, transactionOptions: TRANSACTION_OPTIONS });
}

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
