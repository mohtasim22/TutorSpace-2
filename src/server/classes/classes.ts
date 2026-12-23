import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireRole } from "@/server/auth/session";
import { FULL_REFUND_HOURS } from "@/server/booking/refund-rule";
import { lockClass, seatsTaken } from "@/server/booking/seats";
import { sendMovedEmails, tellBookedStudents, type MovedEmail } from "@/server/classes/moved";
import { classSchema, endTime, hasStarted, type ClassInput } from "@/server/classes/rules";
import { approvedTutorId } from "@/server/tutors/approved";

export type ClassResult =
  | { ok: true; id: string; courseId: string }
  | { ok: false; message: string; fieldErrors: Record<string, string[] | undefined> };

function fail(message: string, fieldErrors: Record<string, string[]> = {}): ClassResult {
  return { ok: false, message, fieldErrors };
}
const NOT_APPROVED = fail("You can manage classes once an admin has approved your profile.");
const NOT_FOUND = fail("Class not found.");
const LOCKED = fail("This class has started, so it can't be changed or deleted.");
const IN_THE_PAST = fail("Please fix the marked fields.", { startsAt: ["Pick a time in the future."] });

// Otherwise a tutor could move a class to start in two minutes, and a student who can't come
// would have no time to cancel.
const TOO_SOON = fail("Please fix the marked fields.", {
  startsAt: ["Students have booked this class, so it can't be moved earlier to a time less than 24 hours from now."],
});

const HAS_BOOKINGS = fail("Students have booked this class, so it can't be deleted. Cancel their bookings first (each gets a full refund).");
const HAS_PAYMENTS = fail("This class has payment history, so it is kept for the record.");

function belowSeatsTaken(taken: number): ClassResult {
  const seats = taken === 1 ? "1 seat is" : `${taken} seats are`;
  return fail("Please fix the marked fields.", {
    capacity: [`${seats} already taken, so the room limit can't be lower than ${taken}.`],
  });
}

const classFields = {
  id: true,
  courseId: true,
  title: true,
  description: true,
  startsAt: true,
  endsAt: true,
  capacity: true,
  priceBdt: true,
} as const;

// The classes of one of the signed-in tutor's courses, earliest first, with who has booked:
// the names of students who paid (never their email or phone) and how many seats are held.
export async function listCourseClasses(courseId: string, now: Date) {
  const user = await requireRole("TUTOR");
  const classes = await db.classSlot.findMany({
    where: { courseId, tutor: { userId: user.id } },
    orderBy: { startsAt: "asc" },
    select: {
      ...classFields,
      bookings: {
        where: { status: { in: ["CONFIRMED", "COMPLETED"] } },
        orderBy: { confirmedAt: "asc" },
        select: { student: { select: { name: true } } },
      },
      _count: { select: { bookings: { where: { status: "HELD", holdExpiresAt: { gt: now } } } } },
    },
  });
  return classes.map(({ bookings, _count, ...item }) => ({
    ...item,
    students: bookings.map((b) => b.student.name),
    seatsHeld: _count.bookings,
  }));
}

// The paid seats of one of the signed-in tutor's classes, so the tutor can cancel one (the
// student is always refunded in full). Names only: never the student's email or phone.
export async function listClassBookings(classId: string) {
  const user = await requireRole("TUTOR");
  return db.booking.findMany({
    where: { classId, status: "CONFIRMED", class: { tutor: { userId: user.id } } },
    orderBy: { confirmedAt: "asc" },
    select: { id: true, priceBdt: true, student: { select: { name: true } } },
  });
}

// One class, found only if it belongs to the signed-in tutor.
export async function getMyClass(id: string) {
  const user = await requireRole("TUTOR");
  return db.classSlot.findFirst({ where: { id, tutor: { userId: user.id } }, select: classFields });
}

function toRow(input: ClassInput) {
  const { durationMinutes, ...fields } = input;
  return { ...fields, endsAt: endTime(input.startsAt, durationMinutes) };
}

export async function createClass(courseId: string, input: unknown, now = new Date()): Promise<ClassResult> {
  const tutorId = await approvedTutorId();
  if (!tutorId) return NOT_APPROVED;
  const parsed = classSchema.safeParse(input);
  if (!parsed.success) return fail("Please fix the marked fields.", z.flattenError(parsed.error).fieldErrors);
  if (hasStarted(parsed.data.startsAt, now)) return IN_THE_PAST;

  // Only on the tutor's own course, and only while that course is active.
  const course = await db.course.findFirst({
    where: { id: courseId, tutorId, status: "ACTIVE" },
    select: { id: true },
  });
  if (!course) return fail("Course not found, or it is archived.");

  const created = await db.classSlot.create({
    data: { ...toRow(parsed.data), courseId, tutorId },
    select: { id: true },
  });
  return { ok: true, id: created.id, courseId };
}

// The tutor's own class if it can still change; otherwise why not: missing, or already started.
async function changeableClass(classId: string, tutorId: string, now: Date): Promise<ClassResult> {
  const existing = await db.classSlot.findFirst({
    where: { id: classId, tutorId },
    select: { courseId: true, startsAt: true },
  });
  if (!existing) return NOT_FOUND;
  if (hasStarted(existing.startsAt, now)) return LOCKED;
  return { ok: true, id: classId, courseId: existing.courseId };
}

export async function updateClass(classId: string, input: unknown, now = new Date()): Promise<ClassResult> {
  const tutorId = await approvedTutorId();
  if (!tutorId) return NOT_APPROVED;
  // The lock first: a started class says so, whatever the form holds (a form opened before
  // the start still sends the old start time, which is now in the past).
  const found = await changeableClass(classId, tutorId, now);
  if (!found.ok) return found;
  const parsed = classSchema.safeParse(input);
  if (!parsed.success) return fail("Please fix the marked fields.", z.flattenError(parsed.error).fieldErrors);
  // A class can't be moved into the past.
  if (hasStarted(parsed.data.startsAt, now)) return IN_THE_PAST;

  // The class row stays locked while the seats are counted and the class is saved, so no
  // booking can slip in between (a booking takes the same lock): every student either booked
  // the new time, or is told about it here.
  const next = toRow(parsed.data);
  let emails: MovedEmail[] = [];
  const result = await db.$transaction(async (tx): Promise<ClassResult> => {
    await lockClass(tx, classId);
    const taken = await seatsTaken(tx, classId, now);
    if (parsed.data.capacity < taken) return belowSeatsTaken(taken);
    const before = await tx.classSlot.findUniqueOrThrow({ where: { id: classId }, select: { startsAt: true, endsAt: true } });
    if (taken > 0 && next.startsAt < before.startsAt && next.startsAt.getTime() - now.getTime() < FULL_REFUND_HOURS * 3_600_000) {
      return TOO_SOON;
    }
    // A class moved to another time gets its "starts in 30 minutes" reminder again.
    const moved = before.startsAt.getTime() !== next.startsAt.getTime();
    // The lock is also part of the update itself: it only matches the tutor's class while it
    // has not started, so nothing can change it after the start, even a request mid-way.
    const { count } = await tx.classSlot.updateMany({
      where: { id: classId, tutorId, startsAt: { gt: now } },
      data: { ...next, ...(moved ? { reminderSentAt: null } : {}) },
    });
    if (count !== 1) return LOCKED;
    if (taken > 0 && (moved || before.endsAt.getTime() !== next.endsAt.getTime())) {
      emails = await tellBookedStudents(tx, { id: classId, title: next.title }, before, next, now);
    }
    return found;
  });
  if (result.ok) sendMovedEmails(emails);
  return result;
}

export async function deleteClass(classId: string, now = new Date()): Promise<ClassResult> {
  const tutorId = await approvedTutorId();
  if (!tutorId) return NOT_APPROVED;
  const found = await changeableClass(classId, tutorId, now);
  if (!found.ok) return found;

  return db.$transaction(async (tx) => {
    await lockClass(tx, classId);
    // Same lock as editing: only the tutor's class, only before it starts.
    const stillOpen = await tx.classSlot.findFirst({
      where: { id: classId, tutorId, startsAt: { gt: now } },
      select: { id: true },
    });
    if (!stillOpen) return LOCKED;
    if ((await seatsTaken(tx, classId, now)) > 0) return HAS_BOOKINGS;
    // Any payment, even a failed or refunded one, is a record that must stay.
    if ((await tx.payment.count({ where: { booking: { classId } } })) > 0) return HAS_PAYMENTS;
    // What's left are holds that ran out or were cancelled before paying: nothing to keep.
    await tx.booking.deleteMany({ where: { classId } });
    await tx.classSlot.delete({ where: { id: classId } });
    return found;
  });
}