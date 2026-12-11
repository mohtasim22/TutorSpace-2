import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ course: { findUnique: vi.fn() }, booking: { count: vi.fn() } }));
const { getCurrentUser } = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/auth/session", () => ({ getCurrentUser }));

import { courseMaterialAccess } from "@/server/materials/access";

const course = { id: "course1", title: "Physics", tutor: { userId: "tutorUser1", displayName: "Rahim" } };
const student = { id: "student1", role: "STUDENT", status: "ACTIVE" };
const refused = {
  ok: false,
  message: "A course's notes are for its tutor and the students who have paid for a class in it.",
};

beforeEach(() => {
  vi.clearAllMocks();
  getCurrentUser.mockResolvedValue(student);
  db.course.findUnique.mockResolvedValue(course);
  db.booking.count.mockResolvedValue(1);
});

describe("courseMaterialAccess", () => {
  it("a student with a paid (CONFIRMED or COMPLETED) booking in a class of the course", async () => {
    await expect(courseMaterialAccess("course1")).resolves.toMatchObject({ ok: true, course: { title: "Physics" } });
    expect(db.booking.count).toHaveBeenCalledWith({
      where: { studentId: "student1", status: { in: ["CONFIRMED", "COMPLETED"] }, class: { courseId: "course1" } },
    });
  });

  it("an outsider, or a student with only a held, cancelled or expired booking, is refused", async () => {
    db.booking.count.mockResolvedValue(0); // the count only includes paid bookings
    await expect(courseMaterialAccess("course1")).resolves.toEqual(refused);
  });

  it("the course's tutor and an admin; not another tutor", async () => {
    getCurrentUser.mockResolvedValue({ id: "tutorUser1", role: "TUTOR", status: "ACTIVE" });
    await expect(courseMaterialAccess("course1")).resolves.toMatchObject({ ok: true });
    getCurrentUser.mockResolvedValue({ id: "admin1", role: "ADMIN", status: "ACTIVE" });
    await expect(courseMaterialAccess("course1")).resolves.toMatchObject({ ok: true });
    getCurrentUser.mockResolvedValue({ id: "tutorUser2", role: "TUTOR", status: "ACTIVE" });
    await expect(courseMaterialAccess("course1")).resolves.toEqual(refused);
    expect(db.booking.count).not.toHaveBeenCalled();
  });

  it("signed out (asked to sign in), suspended, or no such course: refused", async () => {
    getCurrentUser.mockResolvedValue(null);
    await expect(courseMaterialAccess("course1")).resolves.toMatchObject({ ok: false, signIn: true });
    getCurrentUser.mockResolvedValue({ ...student, status: "SUSPENDED" });
    await expect(courseMaterialAccess("course1")).resolves.toMatchObject({ ok: false });
    getCurrentUser.mockResolvedValue(student);
    db.course.findUnique.mockResolvedValue(null);
    await expect(courseMaterialAccess("course1")).resolves.toEqual(refused);
  });
});
