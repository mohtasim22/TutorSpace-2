import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireRole } from "@/server/auth/session";
import { courseSchema } from "@/server/courses/rules";

export type CourseResult =
  | { ok: true; id: string }
  | { ok: false; message: string; fieldErrors: Record<string, string[] | undefined> };

const NOT_APPROVED: CourseResult = {
  ok: false,
  message: "You can manage courses once an admin has approved your profile.",
  fieldErrors: {},
};
const NOT_FOUND: CourseResult = { ok: false, message: "Course not found.", fieldErrors: {} };

// The signed-in tutor's profile id, but only if an admin has approved the profile.
async function approvedTutorId() {
  const user = await requireRole("TUTOR");
  const profile = await db.tutorProfile.findUnique({
    where: { userId: user.id },
    select: { id: true, status: true },
  });
  return profile?.status === "APPROVED" ? profile.id : null;
}

// The signed-in tutor's own courses: active first, then archived.
export async function listMyCourses() {
  const user = await requireRole("TUTOR");
  return db.course.findMany({
    where: { tutor: { userId: user.id } },
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
    select: { id: true, title: true, subject: true, status: true },
  });
}

// One course, found only if it belongs to the signed-in tutor.
// Another tutor's course id gives "not found", so nobody learns it exists.
export async function getMyCourse(id: string) {
  const user = await requireRole("TUTOR");
  return db.course.findFirst({
    where: { id, tutor: { userId: user.id } },
    select: { id: true, title: true, subject: true, description: true, status: true },
  });
}

function invalid(error: z.ZodError): CourseResult {
  return { ok: false, message: "Please fix the marked fields.", fieldErrors: z.flattenError(error).fieldErrors };
}

export async function createCourse(input: unknown): Promise<CourseResult> {
  const tutorId = await approvedTutorId();
  if (!tutorId) return NOT_APPROVED;
  const parsed = courseSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  // The owner is the signed-in tutor, never something the form sends.
  const course = await db.course.create({ data: { ...parsed.data, tutorId }, select: { id: true } });
  return { ok: true, id: course.id };
}

export async function updateCourse(courseId: string, input: unknown): Promise<CourseResult> {
  const tutorId = await approvedTutorId();
  if (!tutorId) return NOT_APPROVED;
  const parsed = courseSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  // Changes only the tutor's own course, and only while it is active
  // (an archived course is restored first). Ownership is part of the update itself.
  const { count } = await db.course.updateMany({
    where: { id: courseId, tutorId, status: "ACTIVE" },
    data: parsed.data,
  });
  return count === 1 ? { ok: true, id: courseId } : NOT_FOUND;
}

// Archive hides a course from students and stops new classes; restore brings it back.
// Courses are never deleted, so their classes, bookings and payments keep their history.
export async function setCourseArchived(courseId: string, archived: boolean): Promise<CourseResult> {
  const tutorId = await approvedTutorId();
  if (!tutorId) return NOT_APPROVED;
  const { count } = await db.course.updateMany({
    where: { id: courseId, tutorId },
    data: { status: archived ? "ARCHIVED" : "ACTIVE" },
  });
  return count === 1 ? { ok: true, id: courseId } : NOT_FOUND;
}