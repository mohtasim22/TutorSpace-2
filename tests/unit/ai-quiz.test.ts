import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ practiceQuiz: { create: vi.fn() } }));
const ai = vi.hoisted(() => ({ materialAccess: vi.fn() }));
const client = vi.hoisted(() => ({ aiConfigured: vi.fn(), askClaude: vi.fn() }));
const limit = vi.hoisted(() => ({ takeQuizSlot: vi.fn(), QUIZZES_PER_HOUR: 10 }));
const pdf = vi.hoisted(() => ({ pdfForClaude: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/ai/access", () => ({
  ...ai,
  NOT_CONFIGURED: "The AI study tools aren't set up on this server yet.",
  NOT_FOR_ADMIN: "The AI study tools are for the course's tutor and its students.",
}));
vi.mock("@/server/ai/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/ai/client")>()),
  ...client,
}));
vi.mock("@/server/ai/limit", () => limit);
vi.mock("@/server/ai/pdf", () => pdf);

import { AiError } from "@/server/ai/client";
import { cleanQuiz, makeQuiz } from "@/server/ai/quiz";

const now = new Date("2026-12-13T10:00:00Z");
const allowed = (role: string, manage = false) => ({
  ok: true,
  canUseAi: manage || role === "STUDENT",
  access: { manage, user: { id: "u1", role }, course: { title: "Physics" } },
  material: { id: "m1", courseId: "c1", title: "Chapter 3", fileUrl: "https://x/ch3.pdf" },
});
const good = (n: number) => ({
  question: `Question ${n}?`,
  options: ["A one", "B two", "C three", "D four"],
  answer_index: n % 4,
  explanation: "Section 3.1 says so.",
});
const stored = (n: number) => ({
  question: `Question ${n}?`,
  options: ["A one", "B two", "C three", "D four"],
  answer: n % 4,
  explanation: "Section 3.1 says so.",
});

beforeEach(() => {
  vi.clearAllMocks();
  ai.materialAccess.mockResolvedValue(allowed("STUDENT"));
  client.aiConfigured.mockReturnValue(true);
  limit.takeQuizSlot.mockResolvedValue(true);
  pdf.pdfForClaude.mockResolvedValue({ type: "document" });
  client.askClaude.mockResolvedValue({ title: " Newton's laws ", questions: [good(1), good(2)] });
  db.practiceQuiz.create.mockResolvedValue({ id: "q1" });
});

describe("cleanQuiz: the rules every question must follow", () => {
  it("keeps good questions, as stored", () => {
    expect(cleanQuiz({ title: " Newton ", questions: [good(1), good(2)] })).toEqual({
      title: "Newton",
      questions: [stored(1), stored(2)],
    });
  });

  it("drops a question without exactly 4 different options, a real answer and an explanation", () => {
    const bad = [
      { ...good(1), options: ["a", "b", "c"] },
      { ...good(1), options: ["a", "b", "c", "d", "e"] },
      { ...good(1), options: ["a", "A", "c", "d"] }, // two the same
      { ...good(1), answer_index: 4 },
      { ...good(1), answer_index: -1 },
      { ...good(1), explanation: " " },
      { ...good(1), question: "" },
    ];
    expect(cleanQuiz({ title: "t", questions: [...bad, good(2)] })?.questions).toEqual([stored(2)]);
    expect(cleanQuiz({ title: "t", questions: bad })).toBeNull();
  });

  it("keeps at most 8 questions, and gives an empty title a name", () => {
    const quiz = cleanQuiz({ title: " ", questions: Array.from({ length: 11 }, (_, i) => good(i)) });
    expect(quiz?.questions).toHaveLength(8);
    expect(quiz?.title).toBe("Practice quiz");
  });
});

describe("makeQuiz", () => {
  it("a student's quiz is private to them", async () => {
    await expect(makeQuiz("m1", now)).resolves.toEqual({ ok: true, quizId: "q1" });
    expect(limit.takeQuizSlot).toHaveBeenCalledWith("u1", now);
    expect(db.practiceQuiz.create).toHaveBeenCalledWith({
      data: {
        courseId: "c1",
        materialId: "m1",
        createdById: "u1",
        kind: "PRIVATE",
        title: "Newton's laws",
        questions: [stored(1), stored(2)],
      },
      select: { id: true },
    });
  });

  it("the tutor's quiz is a draft for the class (not published)", async () => {
    ai.materialAccess.mockResolvedValue(allowed("TUTOR", true));
    await makeQuiz("m1", now);
    expect(db.practiceQuiz.create.mock.calls[0][0].data).toMatchObject({ kind: "COURSE" });
    expect(db.practiceQuiz.create.mock.calls[0][0].data).not.toHaveProperty("publishedAt");
  });

  it("order: access first; an outsider never reaches the AI check, the limit or Claude", async () => {
    ai.materialAccess.mockResolvedValue({ ok: false, message: "A course space is for …" });
    await expect(makeQuiz("m1", now)).resolves.toEqual({ ok: false, message: "A course space is for …" });
    expect(client.aiConfigured).not.toHaveBeenCalled();
    expect(limit.takeQuizSlot).not.toHaveBeenCalled();
    expect(pdf.pdfForClaude).not.toHaveBeenCalled();
  });

  it("an admin is refused before the AI check", async () => {
    ai.materialAccess.mockResolvedValue(allowed("ADMIN"));
    await expect(makeQuiz("m1", now)).resolves.toMatchObject({ ok: false });
    expect(client.aiConfigured).not.toHaveBeenCalled();
  });

  it("order: AI not set up stops before the limit is counted", async () => {
    client.aiConfigured.mockReturnValue(false);
    await expect(makeQuiz("m1", now)).resolves.toEqual({ ok: false, message: "The AI study tools aren't set up on this server yet." });
    expect(limit.takeQuizSlot).not.toHaveBeenCalled();
  });

  it("order: over the limit stops before the PDF is downloaded", async () => {
    limit.takeQuizSlot.mockResolvedValue(false);
    await expect(makeQuiz("m1", now)).resolves.toEqual({
      ok: false,
      message: "You can make 10 quizzes an hour. Try again a little later.",
    });
    expect(pdf.pdfForClaude).not.toHaveBeenCalled();
    expect(client.askClaude).not.toHaveBeenCalled();
  });

  it("a problem with the PDF or Claude is shown as a message and nothing is saved", async () => {
    pdf.pdfForClaude.mockRejectedValue(new AiError("The PDF is larger than 10 MB."));
    await expect(makeQuiz("m1", now)).resolves.toEqual({ ok: false, message: "The PDF is larger than 10 MB." });
    pdf.pdfForClaude.mockResolvedValue({ type: "document" });
    client.askClaude.mockRejectedValue(new AiError("Claude declined to work on this PDF. Ask your tutor to check the file."));
    await expect(makeQuiz("m1", now)).resolves.toMatchObject({ ok: false });
    client.askClaude.mockResolvedValue({ title: "t", questions: [{ ...good(1), options: ["a"] }] });
    await expect(makeQuiz("m1", now)).resolves.toEqual({ ok: false, message: "Claude's quiz didn't come out right. Try again." });
    expect(db.practiceQuiz.create).not.toHaveBeenCalled();
  });
});
