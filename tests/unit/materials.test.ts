import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const db = {
    material: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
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

import { addPdf, deleteMaterial, renameMaterial } from "@/server/materials/materials";

const url = "https://res.cloudinary.com/ourcloud/image/upload/v1/tutorspace/notes/ch3.pdf";
const manager = { ok: true, manage: true, course: { id: "course1", title: "Physics", archived: false } };

beforeEach(() => {
  vi.clearAllMocks();
  access.courseManager.mockResolvedValue(manager);
  access.courseAccess.mockResolvedValue(manager);
  access.paidStudentIds.mockResolvedValue(["s1", "s2"]);
  files.checkUploadedFile.mockResolvedValue({ ok: true, sizeBytes: 2_400_000, isPdf: true });
  db.material.findUnique.mockResolvedValue({ courseId: "course1" });
});

describe("addPdf", () => {
  it("saves the PDF with its checked size, and notifies every paid student, in one transaction", async () => {
    await expect(addPdf("course1", { title: " Chapter 3 ", fileUrl: url })).resolves.toEqual({ ok: true, courseId: "course1" });
    expect(files.checkUploadedFile).toHaveBeenCalledWith(url, "pdf");
    expect(db.material.create).toHaveBeenCalledWith({
      data: { courseId: "course1", kind: "PDF", title: "Chapter 3", fileUrl: url, sizeBytes: 2_400_000 },
      select: { id: true },
    });
    expect(db.notification.createMany).toHaveBeenCalledWith({
      data: [
        { userId: "s1", message: "New notes in Physics: Chapter 3", link: "/courses/course1#notes" },
        { userId: "s2", message: "New notes in Physics: Chapter 3", link: "/courses/course1#notes" },
      ],
    });
    expect(db.$transaction).toHaveBeenCalledTimes(1);
  });

  it("only the course's tutor: the refusal is passed on and nothing is checked or saved", async () => {
    access.courseManager.mockResolvedValue({ ok: false, message: "Only the course's tutor can do this." });
    await expect(addPdf("course1", { title: "Chapter 3", fileUrl: url })).resolves.toEqual({
      ok: false,
      message: "Only the course's tutor can do this.",
    });
    expect(files.checkUploadedFile).not.toHaveBeenCalled();
    expect(db.material.create).not.toHaveBeenCalled();
  });

  it("a file that fails the check (not ours, not a PDF, over 10 MB) is not saved", async () => {
    files.checkUploadedFile.mockResolvedValue({ ok: false, message: "The file is larger than 10 MB." });
    await expect(addPdf("course1", { title: "Chapter 3", fileUrl: url })).resolves.toEqual({
      ok: false,
      message: "The file is larger than 10 MB.",
    });
    expect(db.material.create).not.toHaveBeenCalled();
    expect(db.notification.createMany).not.toHaveBeenCalled();
  });

  it("needs a title of 3 to 120 characters", async () => {
    await expect(addPdf("course1", { title: "ab", fileUrl: url })).resolves.toMatchObject({ ok: false });
    await expect(addPdf("course1", { title: "x".repeat(121), fileUrl: url })).resolves.toMatchObject({ ok: false });
    expect(files.checkUploadedFile).not.toHaveBeenCalled();
  });
});

describe("renameMaterial and deleteMaterial", () => {
  it("the course's tutor renames and deletes", async () => {
    await expect(renameMaterial("m1", "New title")).resolves.toEqual({ ok: true, courseId: "course1" });
    expect(db.material.update).toHaveBeenCalledWith({ where: { id: "m1" }, data: { title: "New title" }, select: { id: true } });
    await expect(deleteMaterial("m1")).resolves.toEqual({ ok: true, courseId: "course1" });
    expect(db.material.deleteMany).toHaveBeenCalledWith({ where: { id: "m1" } });
  });

  it("a student, an admin or another tutor gets 'not found', and nothing changes", async () => {
    access.courseAccess.mockResolvedValue({ ok: true, manage: false });
    await expect(renameMaterial("m1", "New title")).resolves.toMatchObject({ ok: false });
    await expect(deleteMaterial("m1")).resolves.toMatchObject({ ok: false });
    access.courseAccess.mockResolvedValue({ ok: false, message: "no" });
    await expect(deleteMaterial("m1")).resolves.toMatchObject({ ok: false });
    expect(db.material.update).not.toHaveBeenCalled();
    expect(db.material.deleteMany).not.toHaveBeenCalled();
  });
});
