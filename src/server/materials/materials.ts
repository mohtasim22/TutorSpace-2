import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { courseAccess, courseManager, paidStudentIds } from "@/server/courses/access";
import { checkUploadedFile } from "@/server/files/check";
import { notifyUsers, short } from "@/server/notifications/notify";

export type MaterialResult = { ok: true; courseId: string } | { ok: false; message: string };

const titleSchema = z
  .string()
  .trim()
  .min(3, "Give the file a title of at least 3 characters.")
  .max(120, "A title can have at most 120 characters.");

function firstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Please check the title.";
}

// The tutor adds a PDF to the course notes. The browser has uploaded it to Cloudinary; the
// server checks who is asking, then the file itself (ours, a PDF, at most 10 MB), and saves it
// together with a notification for every paid student, in one transaction.
export async function addPdf(courseId: string, input: { title: unknown; fileUrl: unknown }): Promise<MaterialResult> {
  const access = await courseManager(courseId);
  if (!access.ok) return access;
  const title = titleSchema.safeParse(input.title);
  if (!title.success) return { ok: false, message: firstError(title.error) };
  if (typeof input.fileUrl !== "string") return { ok: false, message: "Only a PDF file can be added here." };
  const file = await checkUploadedFile(input.fileUrl, "pdf");
  if (!file.ok) return file;

  const fileUrl = input.fileUrl;
  await db.$transaction(async (tx) => {
    await tx.material.create({
      data: { courseId, kind: "PDF", title: title.data, fileUrl, sizeBytes: file.sizeBytes },
      select: { id: true },
    });
    await notifyUsers(
      tx,
      await paidStudentIds(tx, courseId),
      `New notes in ${short(access.course.title)}: ${short(title.data)}`,
      `/courses/${courseId}#notes`,
    );
  });
  return { ok: true, courseId };
}

// A material of a course the signed-in person manages; anything else is "not found".
async function ownMaterial(materialId: string) {
  const material = await db.material.findUnique({ where: { id: materialId }, select: { courseId: true } });
  if (!material) return null;
  const access = await courseAccess(material.courseId);
  return access.ok && access.manage ? material : null;
}
const NOT_FOUND: MaterialResult = { ok: false, message: "That file wasn't found in your course." };

export async function renameMaterial(materialId: string, newTitle: unknown): Promise<MaterialResult> {
  const material = await ownMaterial(materialId);
  if (!material) return NOT_FOUND;
  const title = titleSchema.safeParse(newTitle);
  if (!title.success) return { ok: false, message: firstError(title.error) };
  await db.material.update({ where: { id: materialId }, data: { title: title.data }, select: { id: true } });
  return { ok: true, courseId: material.courseId };
}

// Removes the file from the course notes. (The copy on Cloudinary stays: the browser uploads
// without a secret, so only the Cloudinary console can delete it.)
export async function deleteMaterial(materialId: string): Promise<MaterialResult> {
  const material = await ownMaterial(materialId);
  if (!material) return NOT_FOUND;
  await db.material.deleteMany({ where: { id: materialId } });
  return { ok: true, courseId: material.courseId };
}
