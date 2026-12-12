import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];
const db = vi.hoisted(() => {
  const db = {
    booking: { findFirst: vi.fn() },
    review: { findUnique: vi.fn(), update: vi.fn(), create: vi.fn(), aggregate: vi.fn(), findMany: vi.fn() },
    tutorProfile: { update: vi.fn() },
    notification: { createMany: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  };
  db.$transaction.mockImplementation((work: (tx: typeof db) => unknown) => work(db));
  return db;
});
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/auth/session", () => ({ requireRole: vi.fn() }));

import { listTutorReviews, saveReviewFor } from "@/server/reviews/reviews";

const now = new Date("2026-12-12T10:00:00Z");
const user = { id: "s1", name: "Nadia Islam" };
const booking = {
  status: "CONFIRMED",
  class: { title: "Newton's laws", endsAt: new Date("2026-12-12T09:00:00Z"), tutorId: "tutor1", tutor: { userId: "tutorUser1" } },
};

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  db.booking.findFirst.mockResolvedValue(booking);
  db.review.findUnique.mockResolvedValue(null);
  db.$queryRaw.mockImplementation(async () => calls.push("lock"));
  db.review.create.mockImplementation(async () => calls.push("create"));
  db.review.aggregate.mockImplementation(async () => {
    calls.push("aggregate");
    return { _avg: { rating: 4.5 }, _count: { _all: 2 } };
  });
});

describe("saveReviewFor", () => {
  it("a first review: lock the tutor's row, save, notify the tutor, then count again", async () => {
    await expect(saveReviewFor(user, "b1", { rating: "5", comment: " Clear and patient. " }, now)).resolves.toEqual({ ok: true });
    expect(db.booking.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "b1", studentId: "s1" } }));
    expect(calls).toEqual(["lock", "create", "aggregate"]);
    expect(db.review.create).toHaveBeenCalledWith({
      data: { bookingId: "b1", tutorId: "tutor1", studentId: "s1", rating: 5, comment: "Clear and patient." },
      select: { id: true },
    });
    expect(db.notification.createMany).toHaveBeenCalledWith({
      data: [{ userId: "tutorUser1", message: "Nadia Islam rated Newton's laws 5 out of 5", link: "/tutors/tutor1#reviews" }],
    });
    // Only VISIBLE reviews count towards the rating.
    expect(db.review.aggregate).toHaveBeenCalledWith({
      where: { tutorId: "tutor1", status: "VISIBLE" },
      _avg: { rating: true },
      _count: { _all: true },
    });
    expect(db.tutorProfile.update).toHaveBeenCalledWith({
      where: { id: "tutor1" },
      data: { ratingAvg: 4.5, reviewCount: 2 },
      select: { id: true },
    });
  });

  it("changing a review updates it (no second review, no second notification)", async () => {
    db.review.findUnique.mockResolvedValue({ id: "r1" });
    await expect(saveReviewFor(user, "b1", { rating: "3", comment: "" }, now)).resolves.toEqual({ ok: true });
    expect(db.review.update).toHaveBeenCalledWith({ where: { bookingId: "b1" }, data: { rating: 3, comment: null }, select: { id: true } });
    expect(db.review.create).not.toHaveBeenCalled();
    expect(db.notification.createMany).not.toHaveBeenCalled();
    expect(db.tutorProfile.update).toHaveBeenCalled();
  });

  it("1 to 5 whole stars only", async () => {
    for (const rating of ["0", "6", "4.5", "", "five"]) {
      await expect(saveReviewFor(user, "b1", { rating, comment: "" }, now), rating).resolves.toMatchObject({ ok: false });
    }
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("not your booking, not paid, or the class hasn't ended: refused and nothing is locked or saved", async () => {
    db.booking.findFirst.mockResolvedValue(null);
    await expect(saveReviewFor(user, "b1", { rating: "5" }, now)).resolves.toEqual({ ok: false, message: "That booking wasn't found." });
    for (const status of ["HELD", "CANCELLED", "EXPIRED"]) {
      db.booking.findFirst.mockResolvedValue({ ...booking, status });
      await expect(saveReviewFor(user, "b1", { rating: "5" }, now)).resolves.toEqual({
        ok: false,
        message: "You can rate a class you paid for.",
      });
    }
    db.booking.findFirst.mockResolvedValue({ ...booking, class: { ...booking.class, endsAt: new Date("2026-12-12T11:00:00Z") } });
    await expect(saveReviewFor(user, "b1", { rating: "5" }, now)).resolves.toEqual({
      ok: false,
      message: "You can rate this class once it has ended.",
    });
    expect(calls).toEqual([]);
  });

  it("a COMPLETED booking may be rated too", async () => {
    db.booking.findFirst.mockResolvedValue({ ...booking, status: "COMPLETED" });
    await expect(saveReviewFor(user, "b1", { rating: "4" }, now)).resolves.toEqual({ ok: true });
  });
});

describe("listTutorReviews", () => {
  it("visible reviews only, with the student's first name only", async () => {
    db.review.findMany.mockResolvedValue([
      { id: "r1", rating: 5, comment: "Great", createdAt: now, student: { name: "Nadia Islam" } },
    ]);
    await expect(listTutorReviews("tutor1")).resolves.toEqual([
      { id: "r1", rating: 5, comment: "Great", createdAt: now, firstName: "Nadia" },
    ]);
    expect(db.review.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { tutorId: "tutor1", status: "VISIBLE" } }));
  });
});
