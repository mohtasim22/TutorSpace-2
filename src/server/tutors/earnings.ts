import "server-only";
import type { RefundStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { TIME_ZONE } from "@/lib/time";
import { requireRole } from "@/server/auth/session";

type PaidPayment = { amountBdt: number; paidAt: Date | null; createdAt: Date; refundStatus: RefundStatus | null; classEndsAt: Date };

export type Earnings = {
  kept: number; // paid and not refunded
  keptHeld: number; // …for classes that have taken place
  keptUpcoming: number; // …for classes still to come (a student may still cancel)
  refunded: number; // refunded, or on its way back
  payments: number;
  months: { key: string; label: string; payments: number; kept: number; refunded: number }[];
};

// What students have paid for the tutor's classes, worked out from the payments themselves.
// Only PAID payments count (a payment that came too late for a seat, or one waiting for an
// admin, never does). Any refund state means the money is going, or has gone, back.
// Months are Bangladesh months of the payment. Pure, so it is easy to test.
export function summariseEarnings(rows: PaidPayment[], now: Date): Earnings {
  const monthKey = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit" });
  const monthLabel = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, month: "short", year: "numeric" });
  const result: Earnings = { kept: 0, keptHeld: 0, keptUpcoming: 0, refunded: 0, payments: rows.length, months: [] };
  const months = new Map<string, Earnings["months"][number]>();
  for (const row of rows) {
    const when = row.paidAt ?? row.createdAt;
    const key = monthKey.format(when);
    const month = months.get(key) ?? { key, label: monthLabel.format(when), payments: 0, kept: 0, refunded: 0 };
    month.payments++;
    if (row.refundStatus === null) {
      result.kept += row.amountBdt;
      month.kept += row.amountBdt;
      if (row.classEndsAt <= now) result.keptHeld += row.amountBdt;
      else result.keptUpcoming += row.amountBdt;
    } else {
      result.refunded += row.amountBdt;
      month.refunded += row.amountBdt;
    }
    months.set(key, month);
  }
  result.months = [...months.values()].sort((a, b) => b.key.localeCompare(a.key));
  return result;
}

export async function myEarnings(now: Date): Promise<Earnings> {
  const user = await requireRole("TUTOR");
  const rows = await db.payment.findMany({
    where: { status: "PAID", booking: { class: { tutor: { userId: user.id } } } },
    take: 5000,
    select: {
      amountBdt: true,
      paidAt: true,
      createdAt: true,
      refundStatus: true,
      booking: { select: { class: { select: { endsAt: true } } } },
    },
  });
  return summariseEarnings(
    rows.map(({ booking, ...p }) => ({ ...p, classEndsAt: booking.class.endsAt })),
    now,
  );
}
