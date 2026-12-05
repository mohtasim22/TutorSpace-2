import { beforeEach, describe, expect, it, vi } from "vitest";

// Stand-ins for the tutor check and the database.
const { requireRole, findProfile, create, updateMany } = vi.hoisted(() => ({
  requireRole: vi.fn(),
  findProfile: vi.fn(),
  create: vi.fn(),
  updateMany: vi.fn(),
}));
vi.mock("@/server/auth/session", () => ({ requireRole }));
vi.mock("@/lib/db", () => ({
  db: { tutorProfile: { findUnique: findProfile }, course: { create, updateMany } },
}));

import { createCourse, setCourseArchived, updateCourse } from "@/server/courses/courses";
import { courseSchema } from "@/server/courses/rules";

const valid = {
  title: "  HSC Physics: Mechanics ",
  subject: "Physics",
  description: "Motion, forces, work and energy, with past HSC questions every week.",
};

beforeEach(() => {
  vi.clearAllMocks();
  requireRole.mockResolvedValue({ id: "user1", role: "TUTOR" });
  findProfile.mockResolvedValue({ id: "tutor1", status: "APPROVED" });
  create.mockResolvedValue({ id: "course1" });
  updateMany.mockResolvedValue({ count: 1 });
});

describe("courseSchema", () => {
  it("accepts a complete course, trims spaces, and drops fields the tutor may not set", () => {
    const course = courseSchema.parse({ ...valid, tutorId: "someone-else", status: "ARCHIVED" });
    expect(course).toEqual({ ...valid, title: "HSC Physics: Mechanics" });
  });

  it("refuses a short title, a subject not on the list, and a short description", () => {
    expect(courseSchema.safeParse({ ...valid, title: "Phy" }).success).toBe(false);
    expect(courseSchema.safeParse({ ...valid, subject: "Astrology" }).success).toBe(false);
    expect(courseSchema.safeParse({ ...valid, description: "Physics." }).success).toBe(false);
  });
});

describe("createCourse", () => {
  it("refuses a tutor who is not approved, without touching the courses", async () => {
    findProfile.mockResolvedValue({ id: "tutor1", status: "PENDING" });
    await expect(createCourse(valid)).resolves.toMatchObject({ ok: false });
    expect(create).not.toHaveBeenCalled();
  });

  it("makes the signed-in tutor the owner, whatever the form says", async () => {
    await expect(createCourse({ ...valid, tutorId: "someone-else" })).resolves.toEqual({ ok: true, id: "course1" });
    expect(create.mock.calls[0][0].data.tutorId).toBe("tutor1");
  });
});

describe("updateCourse", () => {
  it("changes only the tutor's own active course", async () => {
    await updateCourse("course1", valid);
    expect(updateMany.mock.calls[0][0].where).toEqual({ id: "course1", tutorId: "tutor1", status: "ACTIVE" });
  });

  it("says not found for another tutor's course or an archived one", async () => {
    updateMany.mockResolvedValue({ count: 0 });
    await expect(updateCourse("course2", valid)).resolves.toMatchObject({ ok: false, message: "Course not found." });
  });
});

describe("setCourseArchived", () => {
  it("archives and restores only the tutor's own course", async () => {
    await setCourseArchived("course1", true);
    await setCourseArchived("course1", false);
    expect(updateMany.mock.calls[0][0]).toEqual({ where: { id: "course1", tutorId: "tutor1" }, data: { status: "ARCHIVED" } });
    expect(updateMany.mock.calls[1][0].data).toEqual({ status: "ACTIVE" });
  });
});