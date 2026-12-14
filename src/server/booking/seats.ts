import "server-only";
import type { Prisma } from "@/generated/prisma/client";

// The database, or the same database inside a transaction.
type Db = Prisma.TransactionClient;

// The bookings that take a seat: paid ones, and holds whose 15 minutes haven't run out.
// An expired hold stops counting at once, so no timer is needed to free its seat.
export function seatTakingWhere(classId: string, now: Date): Prisma.BookingWhereInput {
  return { classId, ...seatTaking(now) };
}

// The same rule without a class, to count seats for many classes at once (a list of classes).
export function seatTaking(now: Date) {
  return { OR: [{ status: "CONFIRMED" as const }, { status: "HELD" as const, holdExpiresAt: { gt: now } }] };
}

export function seatsTaken(client: Db, classId: string, now: Date): Promise<number> {
  return client.booking.count({ where: seatTakingWhere(classId, now) });
}

// Locks the class row until the transaction ends. Every change that depends on the seat
// count (a booking, a smaller room limit, deleting the class) takes this lock first, so
// two of them can never both act on the same count.
export async function lockClass(client: Db, classId: string): Promise<void> {
  await client.$queryRaw`SELECT id FROM "classSlot" WHERE id = ${classId} FOR UPDATE`;
}