import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireRole } from "@/server/auth/session";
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

// The classes of one of the signed-in tutor's courses, earliest first.
export async function listCourseClasses(courseId: string) {
  const user = await requireRole("TUTOR");
  return db.classSlot.findMany({
    where: { courseId, tutor: { userId: user.id } },
    orderBy: { startsAt: "asc" },
    select: classFields,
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
  // The lock is also part of the update itself: it only matches the tutor's class while it
  // has not started, so nothing can change it after the start, even a request mid-way.
  // (From M3a: the room limit may not go below the seats already taken.)
  const { count } = await db.classSlot.updateMany({
    where: { id: classId, tutorId, startsAt: { gt: now } },
    data: toRow(parsed.data),
  });
  return count === 1 ? found : LOCKED;
}

export async function deleteClass(classId: string, now = new Date()): Promise<ClassResult> {
  const tutorId = await approvedTutorId();
  if (!tutorId) return NOT_APPROVED;
  const found = await changeableClass(classId, tutorId, now);
  if (!found.ok) return found;
  // Same lock as editing. (From M3a: a class with bookings or payments is never deleted;
  // the database refuses too, because bookings point at the class.)
  const { count } = await db.classSlot.deleteMany({ where: { id: classId, tutorId, startsAt: { gt: now } } });
  return count === 1 ? found : LOCKED;
}