import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { makeClass, testDatabaseUrl } from "./fixtures";

// The two "only so many at once" rules of the AI tools, on the real test database.
vi.mock("@/lib/db", async () => ({ db: (await import("./fixtures")).testDb() }));

const CLICKS = 12;

describe.skipIf(!testDatabaseUrl)("AI study tools, on a real database", () => {
  let fixture: Awaited<ReturnType<typeof makeClass>>;
  let db: Awaited<typeof import("@/lib/db")>["db"];
  let materialId: string;

  beforeAll(async () => {
    db = (await import("@/lib/db")).db;
    fixture = await makeClass(db, 1, 1);
    const material = await db.material.create({
      data: {
        courseId: fixture.courseId,
        kind: "PDF",
        title: "Race notes",
        fileUrl: "https://res.cloudinary.com/test/image/upload/v1/race.pdf",
        sizeBytes: 1000,
      },
      select: { id: true },
    });
    materialId = material.id;
  }, 60_000);

  afterAll(async () => {
    await fixture?.remove(); // the AI usage rows go with the users
    await db.$disconnect();
  }, 60_000);

  it(`${CLICKS} quiz requests from one student at the same moment: exactly 10 get through`, async () => {
    const { takeQuizSlot } = await import("@/server/ai/limit");
    const student = fixture.studentIds[0];
    const now = new Date();
    const results = await Promise.all(Array.from({ length: CLICKS }, () => takeQuizSlot(student, now)));
    expect(results.filter(Boolean)).toHaveLength(10);
    await expect(db.aiUsage.count({ where: { userId: student, kind: "QUIZ" } })).resolves.toBe(10);
  }, 60_000);

  it("5 people open a PDF with no summary at the same moment: exactly one starts making it", async () => {
    const { claimSummary } = await import("@/server/ai/summary");
    const now = new Date();
    const results = await Promise.all(Array.from({ length: 5 }, () => claimSummary(materialId, false, now)));
    expect(results.filter(Boolean)).toHaveLength(1);

    // While it is being made (under 3 minutes), nobody else starts it; the tutor's "make it
    // again" waits 5 minutes from the start.
    await expect(claimSummary(materialId, false, new Date(now.getTime() + 60_000))).resolves.toBe(false);
    await expect(claimSummary(materialId, true, new Date(now.getTime() + 4 * 60_000))).resolves.toBe(false);
    await expect(claimSummary(materialId, true, new Date(now.getTime() + 6 * 60_000))).resolves.toBe(true);
  }, 60_000);

  it("the database itself refuses a summary without its time, a quiz of 9 questions, or a shared private quiz", async () => {
    await expect(
      db.material.update({ where: { id: materialId }, data: { summary: { overview: "x" } }, select: { id: true } }),
    ).rejects.toThrow();
    const question = { question: "q", options: ["a", "b", "c", "d"], answer: 0, explanation: "e" };
    const base = { courseId: fixture.courseId, materialId, createdById: fixture.studentIds[0], title: "t" };
    await expect(
      db.practiceQuiz.create({ data: { ...base, kind: "PRIVATE", questions: Array(9).fill(question) }, select: { id: true } }),
    ).rejects.toThrow();
    await expect(
      db.practiceQuiz.create({ data: { ...base, kind: "PRIVATE", questions: [question], publishedAt: new Date() }, select: { id: true } }),
    ).rejects.toThrow();
  }, 60_000);
});
