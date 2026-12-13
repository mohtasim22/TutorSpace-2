import "server-only";
import { db } from "@/lib/db";
import { classReminderEmail, homeworkReminderEmail, sendEmail } from "@/lib/email";
import { formatClock, formatDay } from "@/lib/time";
import { notifyUsers, short } from "@/server/notifications/notify";

export const CLASS_REMINDER_MS = 30 * 60_000; // "your class starts in 30 minutes"
export const HOMEWORK_REMINDER_MS = 24 * 60 * 60_000; // "your homework is due in 24 hours"
export const COMPLETE_AFTER_MS = 15 * 60_000; // the live class closes 15 minutes after the end
export const EMAILS_PER_RUN = 50; // so one run fits in a serverless function's time
const CANDIDATES = 20;

export type ReminderEmail = { to: string; subject: string; text: string; html: string };
export type ReminderReport = { classes: number; homework: number; notified: number; emails: number; completed: number; expired: number };
type Person = { id: string; name: string; email: string };

const appUrl = () => (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");

// Run by the cron every few minutes. Each reminder is sent AT MOST ONCE, even when two runs
// overlap: before anyone is told, one UPDATE "claims" it (sets reminderSentAt, only where it is
// still empty), and only the run whose claim changed the row goes on. The bell notifications are
// written in the same transaction as the claim, so they are never lost; the emails are returned
// to be sent after the reply (a failed email is logged, not sent again).
export async function runReminders(now = new Date()): Promise<{ report: ReminderReport; emails: ReminderEmail[] }> {
  const report: ReminderReport = { classes: 0, homework: 0, notified: 0, emails: 0, completed: 0, expired: 0 };
  const emails: ReminderEmail[] = [];

  report.completed = await completeFinishedBookings(now);
  report.expired = await expireOldHolds(now);

  // ---- Classes starting within 30 minutes ----
  const soon = { gt: now, lte: new Date(now.getTime() + CLASS_REMINDER_MS) };
  const classes = await db.classSlot.findMany({
    where: { reminderSentAt: null, startsAt: soon },
    orderBy: { startsAt: "asc" },
    take: CANDIDATES,
    select: { id: true },
  });
  for (const { id } of classes) {
    if (emails.length >= EMAILS_PER_RUN) break; // the rest wait for the next run (claims untouched)
    const sent = await db.$transaction(async (tx) => {
      const { count } = await tx.classSlot.updateMany({
        where: { id, reminderSentAt: null, startsAt: soon },
        data: { reminderSentAt: now },
      });
      if (count === 0) return null; // another run has it, or it moved
      const item = await tx.classSlot.findUniqueOrThrow({
        where: { id },
        select: {
          title: true,
          startsAt: true,
          tutor: { select: { user: { select: { id: true, name: true, email: true, status: true } } } },
          bookings: {
            where: { status: "CONFIRMED", student: { status: "ACTIVE" } },
            select: { student: { select: { id: true, name: true, email: true } } },
          },
        },
      });
      const students: Person[] = item.bookings.map((b) => b.student);
      if (students.length === 0) return { people: [] as Person[], item }; // nobody booked: no reminder
      const tutor = item.tutor.user;
      const people = tutor.status === "ACTIVE" ? [...students, { id: tutor.id, name: tutor.name, email: tutor.email }] : students;
      await notifyUsers(
        tx,
        people.map((p) => p.id),
        `${short(item.title)} starts at ${formatClock(item.startsAt)}. Join from here.`,
        `/live/${id}`,
      );
      return { people, item };
    });
    if (!sent) continue;
    report.classes++;
    report.notified += sent.people.length;
    for (const person of sent.people) {
      emails.push({ to: person.email, ...classReminderEmail(person.name, sent.item.title, formatClock(sent.item.startsAt), `${appUrl()}/live/${id}`) });
    }
  }

  // ---- Homework due within 24 hours, for students who haven't handed in ----
  const due = { gt: now, lte: new Date(now.getTime() + HOMEWORK_REMINDER_MS) };
  const homework = await db.homework.findMany({
    where: { reminderSentAt: null, dueAt: due },
    orderBy: { dueAt: "asc" },
    take: CANDIDATES,
    select: { id: true },
  });
  for (const { id } of homework) {
    if (emails.length >= EMAILS_PER_RUN) break;
    const sent = await db.$transaction(async (tx) => {
      const { count } = await tx.homework.updateMany({ where: { id, reminderSentAt: null, dueAt: due }, data: { reminderSentAt: now } });
      if (count === 0) return null;
      const item = await tx.homework.findUniqueOrThrow({
        where: { id },
        select: { title: true, dueAt: true, courseId: true, course: { select: { title: true, status: true } } },
      });
      if (item.course.status !== "ACTIVE") return { people: [] as Person[], item };
      const bookings = await tx.booking.findMany({
        where: {
          status: { in: ["CONFIRMED", "COMPLETED"] },
          class: { courseId: item.courseId },
          student: { status: "ACTIVE", submissions: { none: { homeworkId: id } } },
        },
        distinct: ["studentId"],
        select: { student: { select: { id: true, name: true, email: true } } },
      });
      const people: Person[] = bookings.map((b) => b.student);
      await notifyUsers(
        tx,
        people.map((p) => p.id),
        `${short(item.title)} is due ${formatDay(item.dueAt)}, ${formatClock(item.dueAt)}. You haven't handed it in yet.`,
        `/courses/${item.courseId}/homework/${id}`,
      );
      return { people, item };
    });
    if (!sent) continue;
    report.homework++;
    report.notified += sent.people.length;
    const when = `${formatDay(sent.item.dueAt)}, ${formatClock(sent.item.dueAt)}`;
    for (const person of sent.people) {
      emails.push({
        to: person.email,
        ...homeworkReminderEmail(person.name, sent.item.title, sent.item.course.title, when, `${appUrl()}/courses/${sent.item.courseId}/homework/${id}`),
      });
    }
  }

  report.emails = emails.length;
  return { report, emails };
}

// A paid booking becomes COMPLETED once its live class has closed (15 minutes after the end).
// Only CONFIRMED moves: a cancelled or refunded booking is never touched.
export async function completeFinishedBookings(now: Date): Promise<number> {
  const { count } = await db.booking.updateMany({
    where: { status: "CONFIRMED", class: { endsAt: { lt: new Date(now.getTime() - COMPLETE_AFTER_MS) } } },
    data: { status: "COMPLETED" },
  });
  return count;
}

// Tidying: a hold whose 15 minutes are over becomes EXPIRED. Seat counting already ignores an
// old hold (it looks at holdExpiresAt), so this changes no seat; it keeps the data honest. A
// late payment can still confirm an EXPIRED booking if a seat is free (confirmPayment).
export async function expireOldHolds(now: Date): Promise<number> {
  const { count } = await db.booking.updateMany({
    where: { status: "HELD", holdExpiresAt: { lt: now } },
    data: { status: "EXPIRED" },
  });
  return count;
}

// Sends the reminder emails, five at a time. A failure is logged and counted, never retried:
// the bell notification is already saved, and a second email would be a duplicate.
export async function sendReminderEmails(emails: ReminderEmail[]): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < emails.length; i += 5) {
    const results = await Promise.allSettled(emails.slice(i, i + 5).map((email) => sendEmail(email)));
    for (const result of results) {
      if (result.status === "fulfilled") sent++;
      else {
        failed++;
        console.error("A reminder email was not sent:", result.reason instanceof Error ? result.reason.message : result.reason);
      }
    }
  }
  return { sent, failed };
}
