import "server-only";
import { liveClassAccess } from "@/server/access/live";
import { openVideo, type VideoPass } from "@/server/video/daily";
import { whiteboardRoomId } from "@/server/whiteboard/room";

// Entering a live class: the one access check first, and only on a "yes" the person's video
// pass and the whiteboard's room id. On a "no", Daily is never called and no room id is made.
export async function enterLiveClass(classId: string, now = new Date()) {
  const access = await liveClassAccess(classId, now);
  if (!access.ok) return access;
  const video: VideoPass = await openVideo({
    classId: access.cls.id,
    userId: access.user.id,
    name: access.user.name,
    isOwner: access.isOwner,
    passEndsAt: access.passEndsAt,
  });
  return { ...access, video, boardRoomId: whiteboardRoomId(access.cls.id) };
}
