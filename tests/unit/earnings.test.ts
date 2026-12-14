import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireRole, db } = vi.hoisted(() => ({
  requireRole: vi.fn(),
  db: { payment: { findMany: vi.fn() } },
}));
vi.mock("@/server/auth/session", () => ({ requireRole }));
vi.mock("@/lib/db", () => ({ db }));

import { myEarnings, summariseEarnings } from "@/server/tutors/earnings";

const now = new Date("2026-12-13T15:00:00Z");
const past = new Date("2026-12-10T12:00:00Z");
const future = new Date("2026-12-20T12:00:00Z");
const row = (amountBdt: number, paidAt: string, refundStatus: null | "PROCESSING" | "REFUNDED", classEndsAt: Date) => ({
  amountBdt,
  paidAt: new Date(paidAt),
  createdAt: new Date(paidAt),
  refundStatus,
  classEndsAt,
});

beforeEach(() => {
  vi.clearAllMocks();
  requireRole.mockResolvedValue({ id: "t1", role: "TUTOR" });
});

describe("summariseEarnings", () => {
  it("keeps paid money, splits it by whether the class has happened, and counts refunds apart", () => {
    const result = summariseEarnings(
      [
        row(500, "2026-12-01T10:00:00Z", null, past),
        row(300, "2026-12-05T10:00:00Z", null, future),
        row(200, "2026-12-06T10:00:00Z", "PROCESSING", future),
        row(400, "2026-11-20T10:00:00Z", "REFUNDED", past),
      ],
      now,
    );
    expect(result).toMatchObject({ kept: 800, keptHeld: 500, keptUpcoming: 300, refunded: 600, payments: 4 });
  });

  it("groups by Bangladesh month, newest first", () => {
    // 30 Nov, 7:00 pm UTC is already 1 Dec in Dhaka.
    const result = summariseEarnings(
      [row(100, "2026-11-30T19:00:00Z", null, past), row(250, "2026-11-10T10:00:00Z", null, past)],
      now,
    );
    expect(result.months).toEqual([
      { key: "2026-12", label: "Dec 2026", payments: 1, kept: 100, refunded: 0 },
      { key: "2026-11", label: "Nov 2026", payments: 1, kept: 250, refunded: 0 },
    ]);
  });

  it("no payments: all zero", () => {
    expect(summariseEarnings([], now)).toEqual({ kept: 0, keptHeld: 0, keptUpcoming: 0, refunded: 0, payments: 0, months: [] });
  });
});

describe("myEarnings", () => {
  it("checks for a tutor first", async () => {
    requireRole.mockRejectedValue(new Error("REDIRECT /student"));
    await expect(myEarnings(now)).rejects.toThrow("REDIRECT");
    expect(requireRole).toHaveBeenCalledWith("TUTOR");
    expect(db.payment.findMany).not.toHaveBeenCalled();
  });

  it("reads only PAID payments for the tutor's own classes", async () => {
    db.payment.findMany.mockResolvedValue([]);
    await myEarnings(now);
    expect(db.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: "PAID", booking: { class: { tutor: { userId: "t1" } } } } }),
    );
  });
});
