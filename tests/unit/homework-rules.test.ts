import { describe, expect, it } from "vitest";
import { gradeSchema, homeworkSchema, homeworkState, isLate } from "@/server/homework/rules";

const due = new Date("2026-12-14T12:00:00Z"); // Mon 14 Dec, 6:00 pm in Dhaka

describe("homework rules", () => {
  it("the due time is typed in Bangladesh time and stored in UTC", () => {
    const parsed = homeworkSchema.parse({ title: "Problem set 1", instructions: "Do questions 1 to 5.", dueAt: "2026-12-14T18:00", maxPoints: "10" });
    expect(parsed.dueAt.toISOString()).toBe("2026-12-14T12:00:00.000Z");
    expect(parsed.maxPoints).toBe(10);
  });

  it("the full mark is a whole number from 1 to 100", () => {
    const base = { title: "Problem set 1", instructions: "Do questions 1 to 5.", dueAt: "2026-12-14T18:00" };
    for (const maxPoints of ["0", "101", "2.5", ""]) {
      expect(homeworkSchema.safeParse({ ...base, maxPoints }).success, maxPoints).toBe(false);
    }
  });

  it("a grade is 0 to the full mark, whole points", () => {
    expect(gradeSchema(10).safeParse({ points: "10", feedback: "" }).success).toBe(true);
    expect(gradeSchema(10).safeParse({ points: "0", feedback: "" }).success).toBe(true);
    expect(gradeSchema(10).safeParse({ points: "11", feedback: "" }).success).toBe(false);
    expect(gradeSchema(10).safeParse({ points: "-1", feedback: "" }).success).toBe(false);
    expect(gradeSchema(10).safeParse({ points: "7.5", feedback: "" }).success).toBe(false);
  });

  it("Late means handed in after the due time (exactly on time is not late)", () => {
    expect(isLate(due, due)).toBe(false);
    expect(isLate(new Date(due.getTime() + 1000), due)).toBe(true);
  });

  it("where a student's homework stands", () => {
    const before = new Date(due.getTime() - 1);
    const after = new Date(due.getTime() + 1);
    expect(homeworkState(null, due, before)).toBe("to-do");
    expect(homeworkState(null, due, after)).toBe("overdue");
    expect(homeworkState({ gradedAt: null }, due, after)).toBe("handed-in");
    expect(homeworkState({ gradedAt: after }, due, after)).toBe("graded");
  });
});
