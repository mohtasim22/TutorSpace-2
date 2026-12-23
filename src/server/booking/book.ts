import "server-only";
import { db } from "@/lib/db";
import { normalisePhone, PHONE_EXAMPLE } from "@/lib/phone";
import { getCurrentUser, requireRole } from "@/server/auth/session";
import { refundOnCancel, timeChanged } from "@/server/booking/refund-rule";
import { holdSeat, type HoldResult } from "@/server/booking/hold";

export type BookResult =
  | { ok: true; bookingId: string }
  | { ok: false; message: string; fieldErrors: Record<string, string[] | undefined> };

function fail(message: string, fieldErrors: Record<string, string[]> = {}): BookResult {
  return { ok: false, message, fieldErrors };
}

const REFUSED: Record<Extract<HoldResult, { ok: false }>["reason"], string> = {
  NOT_FOUND: "This class can't be booked.",
  STARTED: "This class has started, so it can't be booked.",
  FULL: "Sorry, this class is full.",
  ALREADY_BOOKED: "You already have a seat in this class.",
};

// A student books a seat: the seat is held for 15 minutes while they pay.
// The phone number is asked only the first time (the payment gateway needs one).
export async function bookSeat(classId: string, input: { phone?: unknown }, now = new Date()): Promise<BookResult> {
  const user = await requireRole("STUDENT");
  const saved = await db.user.findUnique({ where: { id: user.id }, select: { phone: true } });

  let newPhone: string | null = null;
  if (!saved?.phone) {
    newPhone = typeof input.phone === "string" ? normalisePhone(input.phone) : null;
    if (!newPhone) {
      return fail("Please fix the marked fields.", {
        phone: [`Enter a Bangladeshi mobile number, like ${PHONE_EXAMPLE}.`],
      });
    }
  }

  const held = await db.$transaction(async (tx) => {
    const result = await holdSeat(tx, classId, user.id, now);
    // Saved with the booking, so a refused booking leaves nothing half-done.
    if (result.ok && newPhone) {
      await tx.user.update({ where: { id: user.id }, data: { phone: newPhone }, select: { id: true } });
    }
    return result;
  });
  return held.ok ? { ok: true, bookingId: held.bookingId } : fail(REFUSED[held.reason]);
}

// The student's own seat: what they agreed to when they booked (the class may have changed since).
type MySeat = { bookingId: string; priceBdt: number; agreedStartsAt: Date; agreedEndsAt: Date; timeChanged: boolean };

// What the class page offers the person looking at it. Worked out on the server; the
// booking itself checks everything again, so this is only for showing the right thing.
export type BookingPanel =
  | { kind: "signed-out" }
  | { kind: "not-a-student" }
  | ({ kind: "confirmed"; refundIfCancelled: boolean } & MySeat)
  | ({ kind: "held"; until: Date } & MySeat)
  | { kind: "full" }
  | { kind: "open"; needsPhone: boolean };

export async function bookingPanel(
  item: { id: string; seatsLeft: number; startsAt: Date; endsAt: Date },
  now: Date,
): Promise<BookingPanel> {
  const { id: classId, seatsLeft } = item;
  const user = await getCurrentUser();
  if (!user) return { kind: "signed-out" };
  if (user.role !== "STUDENT" || user.status !== "ACTIVE") return { kind: "not-a-student" };

  const student = await db.user.findUnique({
    where: { id: user.id },
    select: {
      phone: true,
      bookings: {
        where: { classId, OR: [{ status: "CONFIRMED" }, { status: "HELD", holdExpiresAt: { gt: now } }] },
        select: { id: true, status: true, holdExpiresAt: true, priceBdt: true, agreedStartsAt: true, agreedEndsAt: true },
        take: 1,
      },
    },
  });
  const mine = student?.bookings[0];
  if (mine) {
    const { priceBdt, agreedStartsAt, agreedEndsAt } = mine;
    const changed = timeChanged(mine, item);
    const seat: MySeat = { bookingId: mine.id, priceBdt, agreedStartsAt, agreedEndsAt, timeChanged: changed };
    if (mine.status === "HELD") return { kind: "held", until: mine.holdExpiresAt, ...seat };
    // What cancelling would mean is decided here, on the server, and shown before confirming.
    return { kind: "confirmed", refundIfCancelled: refundOnCancel("STUDENT", item.startsAt, now, changed), ...seat };
  }
  if (seatsLeft === 0) return { kind: "full" };
  return { kind: "open", needsPhone: !student?.phone };
}
