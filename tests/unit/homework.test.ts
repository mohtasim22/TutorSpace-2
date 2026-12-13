import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@/generated/prisma/client";

const db = vi.hoisted(() => {
  const db = {
    homework: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn(), delete: vi.fn() },
    submission: { aggregate: vi.fn(), count: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn(), create: vi.fn() },
    notification: { createMany: vi.fn() },
    $transaction: vi.fn(),
  };
  db.$transaction.mockImplementation((work: (tx: typeof db) => unknown) => work(db));
  return db;
});
const access = vi.hoisted(() => ({ courseAccess: vi.fn(), courseManager: vi.fn(), paidStudentIds: vi.fn() }));
const files = vi.hoisted(() => ({ checkUploadedFile: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/courses/access", () => access);
vi.mock("@/server/files/check", () => files);
vi.mock("@/server/auth/session", () => ({ requireRole: vi.fn() }));

import { createHomework, deleteHomework, gradeSubmission, submitWork, updateHomework } from "@/server/homework/homework";

const now = new Date("2026-12-12T06:00:00Z");
const course = { id: "course1", title: "Physics", archived: false, tutorUserId: "tutorUser1", tutorName: "Rahim" };
const manager = { ok: true, manage: true, user: { id: "tutorUser1", name: "Rahim", role: "TUTOR" }, course };
const student = { ok: true, manage: false, user: { id: "s1", name: "Nadia Islam", role: "STUDENT" }, course };
const input = { title: "Problem set 1", instructions: "Do questions 1 to 5.", dueAt: "2026-12-14T18:00", maxPoints: "10" };
const homework = {
  id: "hw1",
  courseId: "course1",
  title: "Problem set 1",
  instructions: "Do questions 1 to 5.",
  dueAt: new Date("2026-12-14T12:00:00Z"),
  maxPoints: 10,
};
const fileUrl = "https://res.cloudinary.com/ourcloud/image/upload/v1/tutorspace/homework/a.pdf";

beforeEach(() => {
  vi.clearAllMocks();
  access.courseManager.mockResolvedValue(manager);
  access.courseAccess.mockResolvedValue(student);
  access.paidStudentIds.mockResolvedValue(["s1", "s2"]);
  files.checkUploadedFile.mockResolvedValue({ ok: true, sizeBytes: 1000, isPdf: true });
  db.homework.create.mockResolvedValue({ id: "hw1" });
  db.homework.findUnique.mockResolvedValue(homework);
  db.submission.aggregate.mockResolvedValue({ _max: { points: null } });
  db.submission.count.mockResolvedValue(0);
  db.submission.findUnique.mockResolvedValue(null);
  db.submission.updateMany.mockResolvedValue({ count: 1 });
});

describe("createHomework", () => {
  it("saves it and notifies every paid student, in one transaction", async () => {
    await expect(createHomework("course1", input, now)).resolves.toEqual({ ok: true, id: "hw1", courseId: "course1" });
    expect(db.homework.create).toHaveBeenCalledWith({
      data: { title: "Problem set 1", instructions: "Do questions 1 to 5.", dueAt: homework.dueAt, maxPoints: 10, courseId: "course1" },
      select: { id: true },
    });
    const sent = db.notification.createMany.mock.calls[0][0].data;
    expect(sent.map((n: { userId: string }) => n.userId)).toEqual(["s1", "s2"]);
    expect(sent[0]).toEqual({
      userId: "s1",
      message: "New homework in Physics: Problem set 1, due Mon 14 Dec, 6:00 pm",
      link: "/courses/course1/homework/hw1",
    });
  });

  it("the due time must be in the future", async () => {
    const result = await createHomework("course1", { ...input, dueAt: "2026-12-12T12:00" }, now); // = now
    expect(result).toMatchObject({ ok: false, fieldErrors: { dueAt: ["Pick a time in the future."] } });
    expect(db.homework.create).not.toHaveBeenCalled();
  });

  it("only the course's tutor, on an active course", async () => {
    access.courseManager.mockResolvedValue({ ok: false, message: "This course is archived. Restore it to add to it." });
    await expect(createHomework("course1", input, now)).resolves.toMatchObject({ ok: false });
    expect(db.homework.create).not.toHaveBeenCalled();
  });
});

describe("updateHomework", () => {
  it("an overdue homework keeps its due time when only the text changes", async () => {
    const overdue = { ...homework, dueAt: new Date("2026-12-10T12:00:00Z") };
    db.homework.findUnique.mockResolvedValue(overdue);
    await expect(updateHomework("hw1", { ...input, dueAt: "2026-12-10T18:00", title: "Problem set one" }, now)).resolves.toMatchObject({
      ok: true,
    });
  });

  it("a new due time gets its 24-hour reminder again; the same due time keeps it", async () => {
    await updateHomework("hw1", input, now);
    expect(db.homework.update.mock.calls[0][0].data).not.toHaveProperty("reminderSentAt");
    await updateHomework("hw1", { ...input, dueAt: "2026-12-15T18:00" }, now);
    expect(db.homework.update.mock.calls[1][0].data).toMatchObject({ reminderSentAt: null });
  });

  it("a changed due time must be in the future", async () => {
    await expect(updateHomework("hw1", { ...input, dueAt: "2026-12-11T18:00" }, now)).resolves.toMatchObject({
      ok: false,
      fieldErrors: { dueAt: ["Pick a time in the future."] },
    });
    expect(db.homework.update).not.toHaveBeenCalled();
  });

  it("the full mark can't drop below a grade already given", async () => {
    db.submission.aggregate.mockResolvedValue({ _max: { points: 8 } });
    await expect(updateHomework("hw1", { ...input, maxPoints: "5" }, now)).resolves.toMatchObject({
      ok: false,
      fieldErrors: { maxPoints: ["A student already has 8 points, so the full mark can't be lower."] },
    });
    await expect(updateHomework("hw1", { ...input, maxPoints: "8" }, now)).resolves.toMatchObject({ ok: true });
  });

  it("not the tutor's course: not found", async () => {
    access.courseManager.mockResolvedValue({ ok: false, message: "Only the course's tutor can do this." });
    await expect(updateHomework("hw1", input, now)).resolves.toMatchObject({ ok: false, message: "That homework wasn't found in your course." });
  });
});

describe("deleteHomework", () => {
  it("only while nobody has handed in work", async () => {
    db.submission.count.mockResolvedValue(1);
    await expect(deleteHomework("hw1")).resolves.toMatchObject({ ok: false });
    expect(db.homework.delete).not.toHaveBeenCalled();
    db.submission.count.mockResolvedValue(0);
    await expect(deleteHomework("hw1")).resolves.toMatchObject({ ok: true, courseId: "course1" });
  });

  it("work handed in at the same moment: the database's own rule stops it, with the same message", async () => {
    db.homework.delete.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("foreign key", { code: "P2003", clientVersion: "7" }),
    );
    await expect(deleteHomework("hw1")).resolves.toEqual({
      ok: false,
      message: "Students have handed in work for this homework, so it can't be deleted.",
      fieldErrors: {},
    });
  });
});

describe("submitWork", () => {
  const work = { fileUrl, fileName: "answers.pdf", note: "" };

  it("a paid student hands in; the tutor is notified in the same transaction", async () => {
    await expect(submitWork("hw1", work, now)).resolves.toEqual({ ok: true, courseId: "course1", homeworkId: "hw1" });
    expect(files.checkUploadedFile).toHaveBeenCalledWith(fileUrl, "pdf-or-image");
    expect(db.submission.create).toHaveBeenCalledWith({
      data: { fileUrl, fileName: "answers.pdf", sizeBytes: 1000, note: null, submittedAt: now, homeworkId: "hw1", studentId: "s1" },
      select: { id: true },
    });
    expect(db.notification.createMany).toHaveBeenCalledWith({
      data: [{ userId: "tutorUser1", message: "Nadia Islam handed in Problem set 1", link: "/courses/course1/homework/hw1" }],
    });
  });

  it("replacing: only while ungraded (the update itself says gradedAt is still empty)", async () => {
    db.submission.findUnique.mockResolvedValue({ id: "sub1", gradedAt: null });
    await expect(submitWork("hw1", work, now)).resolves.toMatchObject({ ok: true });
    expect(db.submission.updateMany).toHaveBeenCalledWith({
      where: { id: "sub1", gradedAt: null },
      data: expect.objectContaining({ fileUrl, submittedAt: now }),
    });
    expect(db.notification.createMany.mock.calls[0][0].data[0].message).toBe("Nadia Islam handed in a new version of Problem set 1");
  });

  it("graded work is locked, even if the grade landed a moment ago", async () => {
    const LOCKED = { ok: false, message: "Your work has been graded, so it can't be replaced." };
    db.submission.findUnique.mockResolvedValue({ id: "sub1", gradedAt: now });
    await expect(submitWork("hw1", work, now)).resolves.toEqual(LOCKED);
    db.submission.findUnique.mockResolvedValue({ id: "sub1", gradedAt: null });
    db.submission.updateMany.mockResolvedValue({ count: 0 }); // graded between the read and the update
    await expect(submitWork("hw1", work, now)).resolves.toEqual(LOCKED);
    expect(db.notification.createMany).not.toHaveBeenCalled();
  });

  it("only students hand in; outsiders get the access message", async () => {
    access.courseAccess.mockResolvedValue(manager);
    await expect(submitWork("hw1", work, now)).resolves.toEqual({ ok: false, message: "Only students hand in homework." });
    access.courseAccess.mockResolvedValue({ ok: false, message: "A course space is for its tutor and the students who have paid for a class in it." });
    await expect(submitWork("hw1", work, now)).resolves.toMatchObject({ ok: false });
    expect(files.checkUploadedFile).not.toHaveBeenCalled();
  });

  it("a file that fails the check is not saved", async () => {
    files.checkUploadedFile.mockResolvedValue({ ok: false, message: "The file is larger than 10 MB." });
    await expect(submitWork("hw1", work, now)).resolves.toEqual({ ok: false, message: "The file is larger than 10 MB." });
    expect(db.submission.create).not.toHaveBeenCalled();
  });

  it("handed in from two tabs at once: the second gets a clear message", async () => {
    db.submission.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("unique", { code: "P2002", clientVersion: "7" }),
    );
    await expect(submitWork("hw1", work, now)).resolves.toMatchObject({ ok: false, message: expect.stringContaining("another tab") });
  });
});

describe("gradeSubmission", () => {
  const seen = "2026-12-12T05:00:00.000Z";
  beforeEach(() => {
    access.courseAccess.mockResolvedValue(manager);
    db.submission.findUnique.mockResolvedValue({ id: "sub1", studentId: "s1", gradedAt: null, homework });
  });

  it("grades the version the tutor saw, and notifies the student", async () => {
    await expect(gradeSubmission("sub1", { points: "8", feedback: "Good work", seenSubmittedAt: seen }, now)).resolves.toMatchObject({
      ok: true,
    });
    expect(db.submission.updateMany).toHaveBeenCalledWith({
      where: { id: "sub1", submittedAt: new Date(seen) },
      data: { points: 8, feedback: "Good work", gradedAt: now },
    });
    expect(db.notification.createMany).toHaveBeenCalledWith({
      data: [{ userId: "s1", message: "Problem set 1 was graded: 8 of 10", link: "/courses/course1/homework/hw1" }],
    });
  });

  it("the student replaced the file since the tutor looked: the grade is not saved", async () => {
    db.submission.updateMany.mockResolvedValue({ count: 0 });
    await expect(gradeSubmission("sub1", { points: "8", feedback: "", seenSubmittedAt: seen }, now)).resolves.toMatchObject({
      ok: false,
      message: expect.stringContaining("new version"),
    });
    expect(db.notification.createMany).not.toHaveBeenCalled();
  });

  it("points above the full mark, or a student or admin grading, are refused", async () => {
    await expect(gradeSubmission("sub1", { points: "11", feedback: "", seenSubmittedAt: seen }, now)).resolves.toMatchObject({ ok: false });
    access.courseAccess.mockResolvedValue({ ...manager, manage: false });
    await expect(gradeSubmission("sub1", { points: "8", feedback: "", seenSubmittedAt: seen }, now)).resolves.toEqual({
      ok: false,
      message: "Only the course's tutor can grade this work.",
    });
    expect(db.submission.updateMany).not.toHaveBeenCalled();
  });

  it("a second grade is a regrade", async () => {
    db.submission.findUnique.mockResolvedValue({ id: "sub1", studentId: "s1", gradedAt: now, homework });
    await gradeSubmission("sub1", { points: "9", feedback: "", seenSubmittedAt: seen }, now);
    expect(db.notification.createMany.mock.calls[0][0].data[0].message).toBe("Problem set 1 was regraded: 9 of 10");
  });
});
