import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@/generated/prisma/client";

const db = vi.hoisted(() => {
  const db = {
    practiceQuiz: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
    quizReport: { create: vi.fn() },
    notification: { createMany: vi.fn() },
    $transaction: vi.fn(),
  };
  db.$transaction.mockImplementation((work: (tx: typeof db) => unknown) => work(db));
  return db;
});
const access = vi.hoisted(() => ({ courseAccess: vi.fn(), paidStudentIds: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/courses/access", () => access);
vi.mock("@/server/ai/access", () => ({ materialAccess: vi.fn() }));
vi.mock("@/server/ai/client", () => ({ aiConfigured: vi.fn() }));

import {
  deleteQuiz,
  getQuiz,
  publishQuiz,
  questionsFromForm,
  reportCopy,
  reportProblem,
  unpublishQuiz,
  updateCourseQuiz,
} from "@/server/quizzes/quizzes";

const q = { question: "What is inertia?", options: ["Mass", "Speed", "Force", "Time"], answer: 0, explanation: "Section 3.1." };
const course = { id: "c1", title: "Physics", archived: false, tutorUserId: "tutorUser" };
const who = (id: string, role: string, manage = false) => ({ ok: true, manage, user: { id, name: "N", role }, course });
const quizRow = (over: object = {}) => ({
  id: "q1",
  courseId: "c1",
  materialId: "m1",
  createdById: "s1",
  kind: "PRIVATE",
  title: "Newton",
  questions: [q, q],
  publishedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  material: { title: "Chapter 3" },
  ...over,
});
const now = new Date("2026-12-13T10:00:00Z");

beforeEach(() => {
  vi.clearAllMocks();
  db.practiceQuiz.findUnique.mockResolvedValue(quizRow());
  db.practiceQuiz.updateMany.mockResolvedValue({ count: 1 });
  access.courseAccess.mockResolvedValue(who("s1", "STUDENT"));
  access.paidStudentIds.mockResolvedValue(["s1", "s2"]);
});

describe("getQuiz: who may open which quiz", () => {
  it("a student's own quiz: only that student", async () => {
    await expect(getQuiz("q1")).resolves.toMatchObject({ ok: true, canEdit: false, canDelete: true, canReport: true });
    access.courseAccess.mockResolvedValue(who("s2", "STUDENT"));
    await expect(getQuiz("q1")).resolves.toEqual({ ok: false, message: "That quiz wasn't found." });
    access.courseAccess.mockResolvedValue(who("tutorUser", "TUTOR", true));
    await expect(getQuiz("q1")).resolves.toMatchObject({ ok: false });
  });

  it("a class quiz: the tutor (drafts too) and an admin; students only once it is shared", async () => {
    db.practiceQuiz.findUnique.mockResolvedValue(quizRow({ kind: "COURSE", createdById: "tutorUser" }));
    access.courseAccess.mockResolvedValue(who("tutorUser", "TUTOR", true));
    await expect(getQuiz("q1")).resolves.toMatchObject({ ok: true, canEdit: true, canDelete: true, canReport: false });
    access.courseAccess.mockResolvedValue(who("a1", "ADMIN"));
    await expect(getQuiz("q1")).resolves.toMatchObject({ ok: true, canEdit: false, canDelete: false });
    access.courseAccess.mockResolvedValue(who("s1", "STUDENT"));
    await expect(getQuiz("q1")).resolves.toMatchObject({ ok: false });
    db.practiceQuiz.findUnique.mockResolvedValue(quizRow({ kind: "COURSE", createdById: "tutorUser", publishedAt: now }));
    await expect(getQuiz("q1")).resolves.toMatchObject({ ok: true, canEdit: false, canDelete: false, canReport: true });
  });

  it("someone outside the course gets the course's refusal; never who made the quiz", async () => {
    access.courseAccess.mockResolvedValue({ ok: false, message: "A course space is for …" });
    await expect(getQuiz("q1")).resolves.toEqual({ ok: false, message: "A course space is for …" });
    access.courseAccess.mockResolvedValue(who("s1", "STUDENT"));
    const page = await getQuiz("q1");
    expect(page).not.toHaveProperty("quiz.createdById");
  });
});

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}
const qFields = (i: number, over: Record<string, string> = {}) => ({
  [`q${i}.question`]: "What is inertia?",
  [`q${i}.option0`]: "Mass",
  [`q${i}.option1`]: "Speed",
  [`q${i}.option2`]: "Force",
  [`q${i}.option3`]: "Time",
  [`q${i}.answer`]: "2",
  [`q${i}.explanation`]: "Section 3.1.",
  [`q${i}.keep`]: "on",
  ...over,
});

describe("questionsFromForm", () => {
  it("reads every kept question, and drops the unticked ones", () => {
    const result = questionsFromForm(form({ ...qFields(0), ...qFields(1, { [`q1.keep`]: "" }), ...qFields(2) }));
    expect(result).toEqual({ ok: true, questions: [{ ...q, answer: 2 }, { ...q, answer: 2 }] });
  });
  it("says which question is incomplete", () => {
    expect(questionsFromForm(form({ ...qFields(0), ...qFields(1, { "q1.option3": " " }) }))).toEqual({
      ok: false,
      message: "Question 2: fill in the question, all four options, the answer and the explanation.",
    });
    expect(questionsFromForm(form(qFields(0, { "q0.answer": "4" })))).toMatchObject({ ok: false });
  });
  it("a quiz keeps at least one question", () => {
    expect(questionsFromForm(form(qFields(0, { "q0.keep": "" })))).toMatchObject({ ok: false, message: expect.stringContaining("at least one") });
  });
});

describe("the tutor edits, shares and takes back a class quiz", () => {
  beforeEach(() => {
    db.practiceQuiz.findUnique.mockResolvedValue(quizRow({ kind: "COURSE", createdById: "tutorUser" }));
    access.courseAccess.mockResolvedValue(who("tutorUser", "TUTOR", true));
  });

  it("saves the checked title and questions", async () => {
    await expect(updateCourseQuiz("q1", form({ title: " Newton's laws ", ...qFields(0) }))).resolves.toEqual({
      ok: true,
      courseId: "c1",
      materialId: "m1",
    });
    expect(db.practiceQuiz.update).toHaveBeenCalledWith({
      where: { id: "q1" },
      data: { title: "Newton's laws", questions: [{ ...q, answer: 2 }] },
      select: { id: true },
    });
  });

  it("sharing notifies the paid students in the same transaction, and only the first time", async () => {
    await expect(publishQuiz("q1", now)).resolves.toMatchObject({ ok: true });
    expect(db.practiceQuiz.updateMany).toHaveBeenCalledWith({ where: { id: "q1", publishedAt: null }, data: { publishedAt: now } });
    expect(db.notification.createMany).toHaveBeenCalledWith({
      data: [
        { userId: "s1", message: "New practice quiz in Physics: Newton", link: "/quizzes/q1" },
        { userId: "s2", message: "New practice quiz in Physics: Newton", link: "/quizzes/q1" },
      ],
    });
    db.notification.createMany.mockClear();
    db.practiceQuiz.updateMany.mockResolvedValue({ count: 0 });
    await expect(publishQuiz("q1", now)).resolves.toMatchObject({ ok: true });
    expect(db.notification.createMany).not.toHaveBeenCalled();
  });

  it("an archived course's quiz can't be shared", async () => {
    access.courseAccess.mockResolvedValue({ ...who("tutorUser", "TUTOR", true), course: { ...course, archived: true } });
    await expect(publishQuiz("q1", now)).resolves.toMatchObject({ ok: false, message: expect.stringContaining("archived") });
    expect(db.practiceQuiz.updateMany).not.toHaveBeenCalled();
  });

  it("taking it back hides it from students", async () => {
    await expect(unpublishQuiz("q1")).resolves.toMatchObject({ ok: true });
    expect(db.practiceQuiz.update).toHaveBeenCalledWith({ where: { id: "q1" }, data: { publishedAt: null }, select: { id: true } });
  });

  it("nobody else can edit, share or take back: not a student, not another tutor, not a student's private quiz", async () => {
    access.courseAccess.mockResolvedValue(who("s1", "STUDENT"));
    await expect(publishQuiz("q1", now)).resolves.toEqual({ ok: false, message: "That quiz wasn't found." });
    await expect(updateCourseQuiz("q1", form({ title: "Hacked", ...qFields(0) }))).resolves.toMatchObject({ ok: false });
    await expect(unpublishQuiz("q1")).resolves.toMatchObject({ ok: false });
    access.courseAccess.mockResolvedValue(who("tutorUser", "TUTOR", true));
    db.practiceQuiz.findUnique.mockResolvedValue(quizRow());
    await expect(publishQuiz("q1", now)).resolves.toMatchObject({ ok: false });
    expect(db.practiceQuiz.update).not.toHaveBeenCalled();
    expect(db.practiceQuiz.updateMany).not.toHaveBeenCalled();
  });
});

describe("deleteQuiz", () => {
  it("a student deletes their own quiz; the tutor a class quiz; nobody else", async () => {
    await expect(deleteQuiz("q1")).resolves.toMatchObject({ ok: true });
    expect(db.practiceQuiz.deleteMany).toHaveBeenCalledWith({ where: { id: "q1" } });
    db.practiceQuiz.deleteMany.mockClear();
    access.courseAccess.mockResolvedValue(who("s2", "STUDENT"));
    await expect(deleteQuiz("q1")).resolves.toMatchObject({ ok: false });
    db.practiceQuiz.findUnique.mockResolvedValue(quizRow({ kind: "COURSE", createdById: "tutorUser", publishedAt: now }));
    await expect(deleteQuiz("q1")).resolves.toMatchObject({ ok: false });
    expect(db.practiceQuiz.deleteMany).not.toHaveBeenCalled();
  });
});

describe("Report a problem", () => {
  it("saves a copy of the question and notifies the tutor, in one transaction", async () => {
    await expect(reportProblem("q1", { questionNumber: "2", note: " Two answers look right " })).resolves.toMatchObject({ ok: true });
    expect(db.quizReport.create).toHaveBeenCalledWith({
      data: { quizId: "q1", questionNumber: 2, question: reportCopy(q), note: "Two answers look right", userId: "s1" },
      select: { id: true },
    });
    expect(db.notification.createMany).toHaveBeenCalledWith({
      data: [
        {
          userId: "tutorUser",
          message: "A student reported question 2 of a quiz on Chapter 3",
          link: "/courses/c1/materials/m1#reports",
        },
      ],
    });
  });

  it("the copy shows the options and which one the quiz gave as the answer", () => {
    expect(reportCopy(q)).toBe("What is inertia?\nA. Mass (given as the answer)\nB. Speed\nC. Force\nD. Time");
  });

  it("only a student who can see the quiz, and only a question in it", async () => {
    access.courseAccess.mockResolvedValue(who("s2", "STUDENT"));
    await expect(reportProblem("q1", { questionNumber: "1", note: "" })).resolves.toMatchObject({ ok: false });
    access.courseAccess.mockResolvedValue(who("s1", "STUDENT"));
    await expect(reportProblem("q1", { questionNumber: "3", note: "" })).resolves.toEqual({
      ok: false,
      message: "That question isn't in this quiz.",
    });
    await expect(reportProblem("q1", { questionNumber: "9", note: "" })).resolves.toMatchObject({ ok: false });
    expect(db.quizReport.create).not.toHaveBeenCalled();
  });

  it("the tutor (or an admin) doesn't report; they fix the quiz", async () => {
    db.practiceQuiz.findUnique.mockResolvedValue(quizRow({ kind: "COURSE", createdById: "tutorUser", publishedAt: now }));
    access.courseAccess.mockResolvedValue(who("tutorUser", "TUTOR", true));
    await expect(reportProblem("q1", { questionNumber: "1", note: "" })).resolves.toEqual({
      ok: false,
      message: "Only students can report a question.",
    });
    expect(db.quizReport.create).not.toHaveBeenCalled();
  });

  it("the same student reporting the same question twice is told it's already sent", async () => {
    db.quizReport.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "7" }),
    );
    await expect(reportProblem("q1", { questionNumber: "1", note: "" })).resolves.toEqual({
      ok: false,
      message: "You've already reported this question. Your tutor has it.",
    });
  });
});
