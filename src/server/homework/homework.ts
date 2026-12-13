import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { formatClock, formatDay } from "@/lib/time";
import { requireRole } from "@/server/auth/session";
import { courseAccess, courseManager, paidStudentIds } from "@/server/courses/access";
import { checkUploadedFile } from "@/server/files/check";
import { gradeSchema, homeworkSchema, homeworkState, submissionSchema } from "@/server/homework/rules";
import { notifyUsers, short } from "@/server/notifications/notify";

type FieldErrors = Record<string, string[] | undefined>;
export type HomeworkResult =
  | { ok: true; id: string; courseId: string }
  | { ok: false; message: string; fieldErrors: FieldErrors };
export type SimpleResult = { ok: true; courseId: string; homeworkId: string } | { ok: false; message: string };

function fail(message: string, fieldErrors: FieldErrors = {}): HomeworkResult {
  return { ok: false, message, fieldErrors };
}
const NOT_FOUND = "That homework wasn't found in your course.";
const FIX = "Please fix the marked fields.";

function dueText(dueAt: Date) {
  return `${formatDay(dueAt)}, ${formatClock(dueAt)}`;
}
function homeworkLink(courseId: string, homeworkId: string) {
  return `/courses/${courseId}/homework/${homeworkId}`;
}

// ---------- The tutor sets homework ----------

// A new homework for a course, with a notification for every student who has paid for a class
// in it, both in one transaction. The due time must be in the future.
export async function createHomework(courseId: string, input: unknown, now = new Date()): Promise<HomeworkResult> {
  const access = await courseManager(courseId);
  if (!access.ok) return fail(access.message);
  const parsed = homeworkSchema.safeParse(input);
  if (!parsed.success) return fail(FIX, z.flattenError(parsed.error).fieldErrors);
  if (parsed.data.dueAt <= now) return fail(FIX, { dueAt: ["Pick a time in the future."] });

  const homework = await db.$transaction(async (tx) => {
    const created = await tx.homework.create({ data: { ...parsed.data, courseId }, select: { id: true } });
    await notifyUsers(
      tx,
      await paidStudentIds(tx, courseId),
      `New homework in ${short(access.course.title)}: ${short(parsed.data.title)}, due ${dueText(parsed.data.dueAt)}`,
      homeworkLink(courseId, created.id),
    );
    return created;
  });
  return { ok: true, id: homework.id, courseId };
}

// A homework of a course the signed-in tutor manages (active), or null.
async function managedHomework(homeworkId: string) {
  const homework = await db.homework.findUnique({
    where: { id: homeworkId },
    select: { id: true, courseId: true, title: true, instructions: true, dueAt: true, maxPoints: true },
  });
  if (!homework) return null;
  const access = await courseManager(homework.courseId);
  return access.ok ? homework : null;
}

// For the edit form.
export async function getHomeworkForEdit(homeworkId: string) {
  await requireRole("TUTOR");
  return managedHomework(homeworkId);
}

// Changing a homework. A new due time must be in the future (an unchanged one may already have
// passed, so a typo can still be fixed), and the full mark can't drop below a grade already given.
export async function updateHomework(homeworkId: string, input: unknown, now = new Date()): Promise<HomeworkResult> {
  const homework = await managedHomework(homeworkId);
  if (!homework) return fail(NOT_FOUND);
  const parsed = homeworkSchema.safeParse(input);
  if (!parsed.success) return fail(FIX, z.flattenError(parsed.error).fieldErrors);
  const { dueAt, maxPoints } = parsed.data;
  if (dueAt.getTime() !== homework.dueAt.getTime() && dueAt <= now) {
    return fail(FIX, { dueAt: ["Pick a time in the future."] });
  }
  const highest = await db.submission.aggregate({ where: { homeworkId }, _max: { points: true } });
  const top = highest._max.points;
  if (top !== null && maxPoints < top) {
    return fail(FIX, { maxPoints: [`A student already has ${top} points, so the full mark can't be lower.`] });
  }
  // A new due time gets its "due in 24 hours" reminder again.
  const moved = dueAt.getTime() !== homework.dueAt.getTime();
  await db.homework.update({
    where: { id: homeworkId },
    data: { ...parsed.data, ...(moved ? { reminderSentAt: null } : {}) },
    select: { id: true },
  });
  return { ok: true, id: homeworkId, courseId: homework.courseId };
}

// A homework can be deleted only while nobody has handed in work for it (the database refuses
// too: a submission keeps its homework).
export async function deleteHomework(homeworkId: string): Promise<HomeworkResult> {
  const homework = await managedHomework(homeworkId);
  if (!homework) return fail(NOT_FOUND);
  const handedIn = await db.submission.count({ where: { homeworkId } });
  if (handedIn > 0) return fail("Students have handed in work for this homework, so it can't be deleted.");
  try {
    await db.homework.delete({ where: { id: homeworkId }, select: { id: true } });
  } catch (error) {
    // Someone handed in at this very moment: the database's own rule stopped the delete.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return fail("Students have handed in work for this homework, so it can't be deleted.");
    }
    throw error;
  }
  return { ok: true, id: homeworkId, courseId: homework.courseId };
}

// ---------- One homework's page ----------

// Everything the homework page shows, for the people allowed to open the course. A student
// sees only their own work; the course's tutor (and an admin) sees everyone's, with names only.
export async function getHomeworkPage(homeworkId: string, now: Date) {
  const homework = await db.homework.findUnique({
    where: { id: homeworkId },
    select: { id: true, courseId: true, title: true, instructions: true, dueAt: true, maxPoints: true },
  });
  if (!homework) return { ok: false as const, message: "This homework doesn't exist." };
  const access = await courseAccess(homework.courseId);
  if (!access.ok) return access;

  const submissionFields = {
    id: true,
    fileUrl: true,
    fileName: true,
    sizeBytes: true,
    note: true,
    submittedAt: true,
    points: true,
    feedback: true,
    gradedAt: true,
  } as const;

  if (access.user.role === "STUDENT") {
    const mine = await db.submission.findUnique({
      where: { homeworkId_studentId: { homeworkId, studentId: access.user.id } },
      select: submissionFields,
    });
    return { ...access, homework, mine, state: homeworkState(mine, homework.dueAt, now), submissions: null };
  }
  const submissions = await db.submission.findMany({
    where: { homeworkId },
    orderBy: { submittedAt: "asc" },
    select: { ...submissionFields, student: { select: { name: true } } },
  });
  return { ...access, homework, mine: null, state: null, submissions };
}

// ---------- Students hand in work ----------

// A student hands in (or replaces) their work: a PDF or a picture already uploaded to our
// Cloudinary account. Allowed for a student with a paid seat in the course, until the work is
// graded; after the due time it is still taken, and shows as "Late". The tutor is notified in
// the same transaction.
export async function submitWork(
  homeworkId: string,
  input: { fileUrl: unknown; fileName: unknown; note: unknown },
  now = new Date(),
): Promise<SimpleResult> {
  const homework = await db.homework.findUnique({
    where: { id: homeworkId },
    select: { id: true, courseId: true, title: true },
  });
  if (!homework) return { ok: false, message: "This homework doesn't exist." };
  const access = await courseAccess(homework.courseId);
  if (!access.ok) return { ok: false, message: access.message };
  if (access.user.role !== "STUDENT") return { ok: false, message: "Only students hand in homework." };

  const parsed = submissionSchema.safeParse({ fileName: input.fileName, note: input.note ?? "" });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Please check the form." };
  if (typeof input.fileUrl !== "string") return { ok: false, message: "Choose a file." };
  const file = await checkUploadedFile(input.fileUrl, "pdf-or-image");
  if (!file.ok) return file;

  const data = {
    fileUrl: input.fileUrl,
    fileName: parsed.data.fileName,
    sizeBytes: file.sizeBytes,
    note: parsed.data.note,
    submittedAt: now,
  };
  const key = { homeworkId_studentId: { homeworkId, studentId: access.user.id } };
  const LOCKED = { ok: false as const, message: "Your work has been graded, so it can't be replaced." };

  try {
    return await db.$transaction(async (tx) => {
      const existing = await tx.submission.findUnique({ where: key, select: { id: true, gradedAt: true } });
      if (existing?.gradedAt) return LOCKED;
      if (existing) {
        // Only while it is still ungraded: a grade given a moment ago wins.
        const { count } = await tx.submission.updateMany({ where: { id: existing.id, gradedAt: null }, data });
        if (count === 0) return LOCKED;
      } else {
        await tx.submission.create({ data: { ...data, homeworkId, studentId: access.user.id }, select: { id: true } });
      }
      await notifyUsers(
        tx,
        [access.course.tutorUserId],
        `${short(access.user.name, 40)} ${existing ? "handed in a new version of" : "handed in"} ${short(homework.title)}`,
        homeworkLink(homework.courseId, homeworkId),
      );
      return { ok: true as const, courseId: homework.courseId, homeworkId };
    });
  } catch (error) {
    // The same student handed in from two tabs at once: the second one meets the first.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, message: "Your work was just handed in from another tab. Reload the page to see it." };
    }
    throw error;
  }
}

// ---------- The tutor grades ----------

// Points (0 to the full mark) and optional feedback. `seenSubmittedAt` is the hand-in time of
// the version the tutor was looking at: if the student replaced the file since, the grade is
// not saved, so a tutor never grades work they haven't seen. A grade can be changed later.
export async function gradeSubmission(
  submissionId: string,
  input: { points: unknown; feedback: unknown; seenSubmittedAt: unknown },
  now = new Date(),
): Promise<SimpleResult> {
  const submission = await db.submission.findUnique({
    where: { id: submissionId },
    select: {
      id: true,
      studentId: true,
      gradedAt: true,
      homework: { select: { id: true, courseId: true, title: true, maxPoints: true } },
    },
  });
  if (!submission) return { ok: false, message: "That work wasn't found." };
  const { homework } = submission;
  const access = await courseAccess(homework.courseId);
  if (!access.ok || !access.manage) return { ok: false, message: "Only the course's tutor can grade this work." };

  const parsed = gradeSchema(homework.maxPoints).safeParse({ points: input.points, feedback: input.feedback ?? "" });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Please check the grade." };
  const seen = typeof input.seenSubmittedAt === "string" ? new Date(input.seenSubmittedAt) : null;
  if (!seen || Number.isNaN(seen.getTime())) return { ok: false, message: "Reload the page and grade again." };

  return db.$transaction(async (tx) => {
    const { count } = await tx.submission.updateMany({
      where: { id: submissionId, submittedAt: seen },
      data: { points: parsed.data.points, feedback: parsed.data.feedback, gradedAt: now },
    });
    if (count === 0) {
      return { ok: false as const, message: "The student handed in a new version just now. Reload to see it before grading." };
    }
    await notifyUsers(
      tx,
      [submission.studentId],
      `${short(homework.title)} was ${submission.gradedAt ? "regraded" : "graded"}: ${parsed.data.points} of ${homework.maxPoints}`,
      homeworkLink(homework.courseId, homework.id),
    );
    return { ok: true as const, courseId: homework.courseId, homeworkId: homework.id };
  });
}

// ---------- A student's homework, across their courses ----------

// Every homework in the courses where the signed-in student has a paid seat, with where each
// stands: to do (or overdue), handed in, or graded.
export async function listMyHomework(now: Date) {
  const user = await requireRole("STUDENT");
  const rows = await db.homework.findMany({
    where: {
      course: { classes: { some: { bookings: { some: { studentId: user.id, status: { in: ["CONFIRMED", "COMPLETED"] } } } } } },
    },
    orderBy: { dueAt: "asc" },
    take: 200,
    select: {
      id: true,
      title: true,
      dueAt: true,
      maxPoints: true,
      course: { select: { id: true, title: true } },
      submissions: {
        where: { studentId: user.id },
        select: { submittedAt: true, points: true, gradedAt: true },
      },
    },
  });
  return rows.map(({ submissions, ...homework }) => {
    const mine = submissions[0] ?? null;
    return { ...homework, mine, state: homeworkState(mine, homework.dueAt, now) };
  });
}
