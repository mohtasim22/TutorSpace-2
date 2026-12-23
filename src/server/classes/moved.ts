import "server-only";
import { after } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { classMovedEmail, sendEmail } from "@/lib/email";
import { formatClassTime } from "@/lib/time";
import { timeChanged } from "@/server/booking/refund-rule";
import { seatTakingWhere } from "@/server/booking/seats";
import { notifyUsers, short } from "@/server/notifications/notify";

type Times = { startsAt: Date; endsAt: Date };
type Seat = { status: string; agreedStartsAt: Date; agreedEndsAt: Date };
export type MovedEmail = { to: string; subject: string; text: string; html: string };

// What the change means for one student: a paid seat can now be cancelled for a full refund,
// unless the class went back to the time they booked; an unpaid hold only needs a warning.
export function whatItMeans(seat: Seat, next: Times): string {
  if (seat.status !== "CONFIRMED") return "Check the new time before you pay.";
  return timeChanged(seat, next)
    ? "You can cancel for a full refund until the class starts."
    : "That is the time you booked.";
}

// Tells everyone with a seat (paid, or held right now) that the class has a new time. The bell
// notifications are written in the transaction that moved the class, so both are saved or
// neither; the emails are returned, to be sent once that transaction is done.
export async function tellBookedStudents(
  tx: Prisma.TransactionClient,
  item: { id: string; title: string },
  old: Times,
  next: Times,
  now: Date,
): Promise<MovedEmail[]> {
  const seats = await tx.booking.findMany({
    where: { ...seatTakingWhere(item.id, now), student: { status: "ACTIVE" } },
    select: {
      status: true,
      agreedStartsAt: true,
      agreedEndsAt: true,
      student: { select: { id: true, name: true, email: true } },
    },
  });
  const when = formatClassTime(next.startsAt, next.endsAt);
  // Students with the same news are written together.
  const groups = new Map<string, string[]>();
  for (const seat of seats) {
    const news = whatItMeans(seat, next);
    groups.set(news, [...(groups.get(news) ?? []), seat.student.id]);
  }
  for (const [news, ids] of groups) {
    await notifyUsers(tx, ids, `The tutor changed the time of ${short(item.title)}. It is now ${when}. ${news}`, "/student/bookings");
  }
  const url = `${(process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "")}/student/bookings`;
  return seats.map((seat) => ({
    to: seat.student.email,
    ...classMovedEmail(seat.student.name, item.title, formatClassTime(old.startsAt, old.endsAt), when, whatItMeans(seat, next), url),
  }));
}

// Sent after the reply, so the tutor doesn't wait for the mail server. The students already
// have the bell notification, so a failed email is only logged.
export function sendMovedEmails(emails: MovedEmail[]) {
  if (emails.length === 0) return;
  after(async () => {
    for (const email of emails) {
      try {
        await sendEmail(email);
      } catch (error) {
        console.error("Class time email was not sent:", error);
      }
    }
  });
}
