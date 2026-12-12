import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ course: { findUnique: vi.fn() }, booking: { count: vi.fn(), findMany: vi.fn() } }));
const { getCurrentUser } = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/auth/session", () => ({ getCurrentUser }));

import { courseAccess, courseManager, NOT_IN_COURSE, paidStudentIds } from "@/server/courses/access";

const course = {
  id: "course1",
  title: "Physics",
  status: "ACTIVE",
  tutor: { id: "tutor1", userId: "tutorUser1", displayName: "Rahim", status: "APPROVED" },
};
const student = { id: "student1", name: "Nadia", role: "STUDENT", status: "ACTIVE" };
const tutor = { id: "tutorUser1", name: "Rahim", role: "TUTOR", status: "ACTIVE" };
const refused = { ok: false, message: NOT_IN_COURSE };

beforeEach(() => {
  vi.clearAllMocks();
  getCurrentUser.mockResolvedValue(student);
  db.course.findUnique.mockResolvedValue(course);
  db.booking.count.mockResolvedValue(1);
});

describe("courseAccess: who may open a course's space", () => {
  it("a student with a paid (CONFIRMED or COMPLETED) booking in a class of the course; they can't manage it", async () => {
    await expect(courseAccess("course1")).resolves.toMatchObject({ ok: true, manage: false, course: { title: "Physics" } });
    expect(db.booking.count).toHaveBeenCalledWith({
      where: { studentId: "student1", status: { in: ["CONFIRMED", "COMPLETED"] }, class: { courseId: "course1" } },
    });
  });

  it("an outsider, or a student with only a held, cancelled or expired booking, is refused", async () => {
    db.booking.count.mockResolvedValue(0); // the count only includes paid bookings
    await expect(courseAccess("course1")).resolves.toEqual(refused);
  });

  it("the course's tutor manages it; an admin may look but not manage; another tutor is refused", async () => {
    getCurrentUser.mockResolvedValue(tutor);
    await expect(courseAccess("course1")).resolves.toMatchObject({ ok: true, manage: true });
    getCurrentUser.mockResolvedValue({ id: "admin1", name: "A", role: "ADMIN", status: "ACTIVE" });
    await expect(courseAccess("course1")).resolves.toMatchObject({ ok: true, manage: false });
    getCurrentUser.mockResolvedValue({ id: "tutorUser2", name: "B", role: "TUTOR", status: "ACTIVE" });
    await expect(courseAccess("course1")).resolves.toEqual(refused);
    expect(db.booking.count).not.toHaveBeenCalled();
  });

  it("a tutor whose profile is no longer approved can open the course but not manage it", async () => {
    getCurrentUser.mockResolvedValue(tutor);
    db.course.findUnique.mockResolvedValue({ ...course, tutor: { ...course.tutor, status: "REJECTED" } });
    await expect(courseAccess("course1")).resolves.toMatchObject({ ok: true, manage: false });
  });

  it("signed out (asked to sign in), suspended, or no such course: refused", async () => {
    getCurrentUser.mockResolvedValue(null);
    await expect(courseAccess("course1")).resolves.toMatchObject({ ok: false, signIn: true });
    getCurrentUser.mockResolvedValue({ ...student, status: "SUSPENDED" });
    await expect(courseAccess("course1")).resolves.toMatchObject({ ok: false });
    getCurrentUser.mockResolvedValue(student);
    db.course.findUnique.mockResolvedValue(null);
    await expect(courseAccess("course1")).resolves.toEqual(refused);
  });
});

describe("courseManager: who may add to a course", () => {
  it("only the course's own tutor, and only while the course is active", async () => {
    getCurrentUser.mockResolvedValue(tutor);
    await expect(courseManager("course1")).resolves.toMatchObject({ ok: true });
    db.course.findUnique.mockResolvedValue({ ...course, status: "ARCHIVED" });
    await expect(courseManager("course1")).resolves.toEqual({
      ok: false,
      message: "This course is archived. Restore it to add to it.",
    });
  });

  it("a paid student or an admin can't", async () => {
    await expect(courseManager("course1")).resolves.toEqual({ ok: false, message: "Only the course's tutor can do this." });
    getCurrentUser.mockResolvedValue({ id: "admin1", name: "A", role: "ADMIN", status: "ACTIVE" });
    await expect(courseManager("course1")).resolves.toEqual({ ok: false, message: "Only the course's tutor can do this." });
  });
});

describe("paidStudentIds: who gets a course's news", () => {
  it("each active student with a paid booking in the course, once", async () => {
    db.booking.findMany.mockResolvedValue([{ studentId: "s1" }, { studentId: "s2" }]);
    await expect(paidStudentIds(db as never, "course1")).resolves.toEqual(["s1", "s2"]);
    expect(db.booking.findMany).toHaveBeenCalledWith({
      where: { status: { in: ["CONFIRMED", "COMPLETED"] }, class: { courseId: "course1" }, student: { status: "ACTIVE" } },
      distinct: ["studentId"],
      select: { studentId: true },
    });
  });
});
