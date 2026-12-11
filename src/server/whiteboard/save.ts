import "server-only";
import { cloudinaryConfig, isOurCloudinaryImage } from "@/lib/cloudinary";
import { db } from "@/lib/db";
import { formatDay } from "@/lib/time";
import { liveClassAccess } from "@/server/access/live";

export type SaveBoardResult = { ok: true; courseId: string } | { ok: false; message: string };

// Saves a picture of the whiteboard into the course's notes. tldraw's sync rooms are not
// permanent storage; this is what lets students open the board again next week.
//
// The browser has already uploaded the picture to Cloudinary. Here: the SAME access check as
// entering the class, then only the tutor (or an admin) may save, and only an address on our
// own Cloudinary account is kept. The material is linked to the class AND its course.
export async function saveBoard(classId: string, fileUrl: string, now = new Date()): Promise<SaveBoardResult> {
  const access = await liveClassAccess(classId, now);
  if (!access.ok) return access;
  if (!access.isOwner) return { ok: false, message: "Only the tutor can save the board to the course notes." };

  const cloudinary = cloudinaryConfig();
  if (!cloudinary) return { ok: false, message: "File uploads aren't set up on this server yet." };
  if (!isOurCloudinaryImage(fileUrl, cloudinary.cloudName)) {
    return { ok: false, message: "That picture of the board couldn't be saved. Try again." };
  }

  const { cls } = access;
  await db.material.create({
    data: {
      courseId: cls.courseId,
      classId: cls.id,
      kind: "BOARD",
      title: `Whiteboard · ${cls.title} · ${formatDay(cls.startsAt)}`.slice(0, 200),
      fileUrl,
    },
    select: { id: true },
  });
  return { ok: true, courseId: cls.courseId };
}
