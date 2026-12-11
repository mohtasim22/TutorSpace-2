import { beforeEach, describe, expect, it, vi } from "vitest";

// Stand-ins for the session, the database, Daily and the whiteboard room id.
const db = vi.hoisted(() => ({ classSlot: { findUnique: vi.fn() }, booking: { findMany: vi.fn() } }));
const { getCurrentUser } = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
const video = vi.hoisted(() => ({ openVideo: vi.fn() }));
const board = vi.hoisted(() => ({ whiteboardRoomId: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/auth/session", () => ({ getCurrentUser }));
vi.mock("@/server/video/daily", () => video);
vi.mock("@/server/whiteboard/room", () => board);

import { enterLiveClass } from "@/server/access/enter";
import { liveClassAccess } from "@/server/access/live";

const during = new Date("2026-12-13T12:30:00Z");
const row = {
  id: "class1",
  title: "Newton's laws",
  startsAt: new Date("2026-12-13T12:00:00Z"),
  endsAt: new Date("2026-12-13T13:00:00Z"),
  course: { id: "course1", title: "Physics" },
  tutor: { userId: "tutorUser1", displayName: "Rahim" },
};
const student = { id: "student1", name: "Tasnim", role: "STUDENT", status: "ACTIVE" };

beforeEach(() => {
  vi.clearAllMocks();
  getCurrentUser.mockResolvedValue(student);
  db.classSlot.findUnique.mockResolvedValue(row);
  db.booking.findMany.mockResolvedValue([{ status: "CONFIRMED", createdAt: new Date() }]);
  video.openVideo.mockResolvedValue({ ok: true, roomUrl: "https://x.daily.co/ts-class-class1", token: "tok" });
  board.whiteboardRoomId.mockReturnValue("ts-wb-abc");
});

describe("liveClassAccess: the facts come from the server", () => {
  it("reads only the signed-in student's own bookings for this class", async () => {
    await expect(liveClassAccess("class1", during)).resolves.toMatchObject({ ok: true, isOwner: false });
    expect(db.booking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { classId: "class1", studentId: "student1" } }),
    );
  });

  it("a tutor or admin is never looked up as a student", async () => {
    getCurrentUser.mockResolvedValue({ ...student, id: "tutorUser1", role: "TUTOR" });
    await expect(liveClassAccess("class1", during)).resolves.toMatchObject({ ok: true, isOwner: true });
    expect(db.booking.findMany).not.toHaveBeenCalled();
  });

  it("signed out: refused without touching the database", async () => {
    getCurrentUser.mockResolvedValue(null);
    await expect(liveClassAccess("class1", during)).resolves.toEqual({ ok: false, message: "Please sign in to join this class." });
    expect(db.classSlot.findUnique).not.toHaveBeenCalled();
  });

  it("no such class: refused", async () => {
    db.classSlot.findUnique.mockResolvedValue(null);
    await expect(liveClassAccess("nope", during)).resolves.toEqual({ ok: false, message: "This class doesn't exist." });
  });
});

describe("enterLiveClass: video and whiteboard only after a yes", () => {
  it("a paid student gets their own video pass and the board's room id", async () => {
    const entry = await enterLiveClass("class1", during);
    expect(entry).toMatchObject({ ok: true, boardRoomId: "ts-wb-abc", video: { ok: true, token: "tok" } });
    expect(video.openVideo).toHaveBeenCalledWith({
      classId: "class1",
      userId: "student1",
      name: "Tasnim",
      isOwner: false,
      passEndsAt: new Date("2026-12-13T13:15:00Z"),
    });
  });

  it("a refusal never calls Daily and never makes a room id (for video and board alike)", async () => {
    for (const status of [null, "HELD", "CANCELLED", "EXPIRED"]) {
      db.booking.findMany.mockResolvedValue(status ? [{ status, createdAt: new Date() }] : []);
      await expect(enterLiveClass("class1", during)).resolves.toMatchObject({ ok: false });
    }
    getCurrentUser.mockResolvedValue({ ...student, id: "otherTutor", role: "TUTOR" });
    await expect(enterLiveClass("class1", during)).resolves.toEqual({ ok: false, message: "This is not your class." });
    db.booking.findMany.mockResolvedValue([{ status: "CONFIRMED", createdAt: new Date() }]);
    getCurrentUser.mockResolvedValue(student);
    await expect(enterLiveClass("class1", new Date("2026-12-13T14:00:00Z"))).resolves.toMatchObject({ ok: false });
    expect(video.openVideo).not.toHaveBeenCalled();
    expect(board.whiteboardRoomId).not.toHaveBeenCalled();
  });
});
