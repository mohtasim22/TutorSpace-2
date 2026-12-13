import "server-only";
import type { Role, UserStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { requireRole } from "@/server/auth/session";

export type UserFilters = { q: string; role: Role | null };
export const USERS_LIMIT = 50;
const ROLES: Role[] = ["STUDENT", "TUTOR", "ADMIN"];

export function readUserFilters(params: { q?: string; role?: string }): UserFilters {
  const q = (params.q ?? "").trim().slice(0, 100);
  const role = ROLES.find((r) => r === params.role) ?? null;
  return { q, role };
}

// Accounts for the admin, newest first: name or email contains the words, optionally one role.
// Admin only (checked here, so no page can show the list to anyone else by mistake).
export async function listUsers(filters: UserFilters) {
  await requireRole("ADMIN");
  const contains = { contains: filters.q, mode: "insensitive" } as const;
  return db.user.findMany({
    where: {
      ...(filters.role ? { role: filters.role } : {}),
      ...(filters.q ? { OR: [{ name: contains }, { email: contains }] } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: USERS_LIMIT,
    select: { id: true, name: true, email: true, role: true, status: true, createdAt: true },
  });
}

// One account, with what the admin must know before suspending it: for a tutor, the classes
// still to come that students have paid for (cancel those first, with a refund).
export async function getUserForAdmin(id: string, now: Date) {
  const admin = await requireRole("ADMIN");
  const user = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      createdAt: true,
      tutorProfile: { select: { id: true, displayName: true, status: true } },
    },
  });
  if (!user) return null;
  const upcoming = user.tutorProfile
    ? await db.classSlot.findMany({
        where: { tutorId: user.tutorProfile.id, startsAt: { gt: now }, bookings: { some: { status: { in: ["HELD", "CONFIRMED"] } } } },
        orderBy: { startsAt: "asc" },
        take: 20,
        select: {
          id: true,
          title: true,
          startsAt: true,
          _count: { select: { bookings: { where: { status: { in: ["HELD", "CONFIRMED"] } } } } },
        },
      })
    : [];
  const booked = user.role === "STUDENT"
    ? await db.booking.count({ where: { studentId: id, status: "CONFIRMED", class: { startsAt: { gt: now } } } })
    : 0;
  return {
    user,
    self: admin.id === id,
    upcoming: upcoming.map(({ _count, ...c }) => ({ ...c, students: _count.bookings })),
    upcomingBookings: booked,
  };
}

export type StatusResult = { ok: true; status: UserStatus } | { ok: false; message: string };

// Suspend or reactivate an account. Not your own (an admin can't lock themselves out) and not
// another admin's (admins are made by the seed script, outside the app). Suspending also ends
// every session at once, in the same transaction: the person is signed out everywhere, and the
// guard on every page sends them to "suspended". A suspended tutor drops out of Find a tutor and
// their classes can't be booked (LISTED_TUTOR).
export async function setUserStatus(userId: string, status: unknown): Promise<StatusResult> {
  const admin = await requireRole("ADMIN");
  if (status !== "ACTIVE" && status !== "SUSPENDED") return { ok: false, message: "Reload the page and try again." };
  if (userId === admin.id) return { ok: false, message: "You can't suspend your own account." };
  const target = await db.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (!target) return { ok: false, message: "That account wasn't found." };
  if (target.role === "ADMIN") return { ok: false, message: "Admin accounts can't be suspended here." };
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { status }, select: { id: true } });
    if (status === "SUSPENDED") await tx.session.deleteMany({ where: { userId } });
  });
  return { ok: true, status };
}
