import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const db = {
    announcement: { create: vi.fn(), findUnique: vi.fn(), deleteMany: vi.fn() },
    notification: { createMany: vi.fn() },
    $transaction: vi.fn(),
  };
  db.$transaction.mockImplementation((work: (tx: typeof db) => unknown) => work(db));
  return db;
});
const access = vi.hoisted(() => ({ courseAccess: vi.fn(), courseManager: vi.fn(), paidStudentIds: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/courses/access", () => access);

import { deleteAnnouncement, postAnnouncement } from "@/server/announcements/announcements";

const manager = { ok: true, manage: true, course: { id: "course1", title: "Physics", tutorName: "Rahim" } };

beforeEach(() => {
  vi.clearAllMocks();
  access.courseManager.mockResolvedValue(manager);
  access.courseAccess.mockResolvedValue(manager);
  access.paidStudentIds.mockResolvedValue(["s1"]);
  db.announcement.findUnique.mockResolvedValue({ courseId: "course1" });
});

describe("announcements", () => {
  it("the tutor posts; paid students are notified in the same transaction", async () => {
    await expect(postAnnouncement("course1", "  No class on Friday.  ")).resolves.toEqual({ ok: true, courseId: "course1" });
    expect(db.announcement.create).toHaveBeenCalledWith({
      data: { courseId: "course1", body: "No class on Friday." },
      select: { id: true },
    });
    expect(db.notification.createMany).toHaveBeenCalledWith({
      data: [{ userId: "s1", message: "Rahim in Physics: No class on Friday.", link: "/courses/course1#announcements" }],
    });
  });

  it("empty, or over 2000 characters, is refused", async () => {
    await expect(postAnnouncement("course1", "   ")).resolves.toMatchObject({ ok: false });
    await expect(postAnnouncement("course1", "x".repeat(2001))).resolves.toMatchObject({ ok: false });
    expect(db.announcement.create).not.toHaveBeenCalled();
  });

  it("someone who doesn't manage the course can't post or delete", async () => {
    access.courseManager.mockResolvedValue({ ok: false, message: "Only the course's tutor can do this." });
    await expect(postAnnouncement("course1", "Hi")).resolves.toMatchObject({ ok: false });
    access.courseAccess.mockResolvedValue({ ok: true, manage: false });
    await expect(deleteAnnouncement("a1")).resolves.toMatchObject({ ok: false });
    expect(db.announcement.deleteMany).not.toHaveBeenCalled();
  });

  it("the tutor deletes one", async () => {
    await expect(deleteAnnouncement("a1")).resolves.toEqual({ ok: true, courseId: "course1" });
    expect(db.announcement.deleteMany).toHaveBeenCalledWith({ where: { id: "a1" } });
  });
});
