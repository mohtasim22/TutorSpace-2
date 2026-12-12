import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));
import { QUIZZES_PER_HOUR, takeQuizSlotIn } from "@/server/ai/limit";

function fakeTx(used: number) {
  return {
    $queryRaw: vi.fn().mockResolvedValue([]),
    aiUsage: { count: vi.fn().mockResolvedValue(used), create: vi.fn() },
  };
}
const now = new Date("2026-12-13T10:00:00Z");

describe("takeQuizSlotIn: 10 quizzes per person per hour", () => {
  it("locks the person's row, counts the last hour, and writes the new request before Claude is asked", async () => {
    const tx = fakeTx(9);
    await expect(takeQuizSlotIn(tx as never, "u1", now)).resolves.toBe(true);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.aiUsage.count).toHaveBeenCalledWith({
      where: { userId: "u1", kind: "QUIZ", createdAt: { gt: new Date("2026-12-13T09:00:00Z") } },
    });
    expect(tx.aiUsage.create).toHaveBeenCalledWith({ data: { userId: "u1", kind: "QUIZ", createdAt: now }, select: { id: true } });
    // The lock comes first.
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.aiUsage.count.mock.invocationCallOrder[0]);
  });

  it("the eleventh request in an hour is refused and not written", async () => {
    expect(QUIZZES_PER_HOUR).toBe(10);
    const tx = fakeTx(10);
    await expect(takeQuizSlotIn(tx as never, "u1", now)).resolves.toBe(false);
    expect(tx.aiUsage.create).not.toHaveBeenCalled();
  });
});
