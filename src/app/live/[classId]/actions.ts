"use server";

import { saveBoard, type SaveBoardResult } from "@/server/whiteboard/save";

// "Save board to notes": everything is checked in saveBoard (the access check, tutor only,
// and that the picture is on our Cloudinary account).
export async function saveBoardAction(classId: unknown, fileUrl: unknown): Promise<SaveBoardResult> {
  if (typeof classId !== "string" || typeof fileUrl !== "string") {
    return { ok: false, message: "That picture of the board couldn't be saved. Try again." };
  }
  return saveBoard(classId, fileUrl);
}
