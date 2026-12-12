import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { courseAccess, courseManager, paidStudentIds } from "@/server/courses/access";
import { notifyUsers, short } from "@/server/notifications/notify";

export type AnnouncementResult = { ok: true; courseId: string } | { ok: false; message: string };

const bodySchema = z
  .string()
  .trim()
  .min(1, "Write something first.")
  .max(2000, "An announcement can have at most 2000 characters.");

// The tutor posts a short message to the whole course; every paid student is notified, in the
// same transaction.
export async function postAnnouncement(courseId: string, body: unknown): Promise<AnnouncementResult> {
  const access = await courseManager(courseId);
  if (!access.ok) return access;
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Please check the message." };

  await db.$transaction(async (tx) => {
    await tx.announcement.create({ data: { courseId, body: parsed.data }, select: { id: true } });
    await notifyUsers(
      tx,
      await paidStudentIds(tx, courseId),
      `${short(access.course.tutorName, 40)} in ${short(access.course.title, 40)}: ${short(parsed.data, 80)}`,
      `/courses/${courseId}#announcements`,
    );
  });
  return { ok: true, courseId };
}

export async function deleteAnnouncement(announcementId: string): Promise<AnnouncementResult> {
  const item = await db.announcement.findUnique({ where: { id: announcementId }, select: { courseId: true } });
  const access = item ? await courseAccess(item.courseId) : null;
  if (!item || !access?.ok || !access.manage) return { ok: false, message: "That announcement wasn't found in your course." };
  await db.announcement.deleteMany({ where: { id: announcementId } });
  return { ok: true, courseId: item.courseId };
}
