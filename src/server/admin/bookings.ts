import "server-only";
import type { BookingStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { requireRole } from "@/server/auth/session";

export const BOOKING_STATUSES: BookingStatus[] = ["CONFIRMED", "HELD", "COMPLETED", "CANCELLED", "EXPIRED"];
export const BOOKINGS_LIMIT = 50;
export type BookingFilters = { q: string; status: BookingStatus | null };

export function readBookingFilters(params: { q?: string; status?: string }): BookingFilters {
  return {
    q: (params.q ?? "").trim().slice(0, 100),
    status: BOOKING_STATUSES.find((s) => s === params.status) ?? null,
  };
}

// Every booking for the admin, newest first: who, which class, where it stands and its
// payment. Admin only. Cancelling is done on the class's page (one place for it).
export async function listBookingsForAdmin(filters: BookingFilters) {
  await requireRole("ADMIN");
  const contains = { contains: filters.q, mode: "insensitive" } as const;
  return db.booking.findMany({
    where: {
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.q ? { OR: [{ student: { name: contains } }, { class: { title: contains } }] } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: BOOKINGS_LIMIT,
    select: {
      id: true,
      status: true,
      priceBdt: true,
      createdAt: true,
      student: { select: { id: true, name: true } },
      class: { select: { id: true, title: true, startsAt: true, endsAt: true } },
      payments: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true, refundStatus: true } },
    },
  });
}
