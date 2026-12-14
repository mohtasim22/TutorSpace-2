import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  classSlot: { findMany: vi.fn() },
  tutorProfile: { findMany: vi.fn() },
  course: { findMany: vi.fn() },
}));
vi.mock("@/lib/db", () => ({ db }));

import { browseClasses, classBrowseWhere, parseClassFilters, subjectsWithClasses, topTutors } from "@/server/classes/browse";

// Sun 13 Dec 2026, 9:00 pm in Dhaka (15:00 UTC).
const now = new Date("2026-12-13T15:00:00Z");
const listed = { status: "APPROVED", user: { status: "ACTIVE" } };

beforeEach(() => vi.clearAllMocks());

describe("parseClassFilters", () => {
  it("keeps known values, trims words and ignores the rest", () => {
    expect(parseClassFilters({ q: "  waves ", subject: "Physics", when: "week" })).toEqual({ q: "waves", subject: "Physics", when: "week" });
    expect(parseClassFilters({ q: "x".repeat(99), subject: "Magic", when: "yesterday" })).toEqual({ q: "x".repeat(60), subject: null, when: "any" });
    expect(parseClassFilters({ subject: ["Chemistry", "Physics"] })).toMatchObject({ subject: "Chemistry" });
  });
});

describe("classBrowseWhere", () => {
  it("only classes still to come, in active courses, of listed tutors", () => {
    expect(classBrowseWhere({ q: "", subject: null, when: "any" }, now)).toEqual({
      startsAt: { gt: now },
      course: { status: "ACTIVE" },
      tutor: listed,
    });
  });

  it("'today' ends at midnight in Dhaka, 'week' 7 days from now", () => {
    expect(classBrowseWhere({ q: "", subject: null, when: "today" }, now).startsAt).toEqual({
      gt: now,
      lt: new Date("2026-12-13T18:00:00Z"), // 14 Dec 00:00 in Dhaka
    });
    expect(classBrowseWhere({ q: "", subject: null, when: "week" }, now).startsAt).toEqual({
      gt: now,
      lt: new Date("2026-12-20T15:00:00Z"),
    });
  });

  it("a subject narrows the course; words match the class, the course or the tutor", () => {
    const where = classBrowseWhere({ q: "waves", subject: "Physics", when: "any" }, now);
    expect(where.course).toEqual({ status: "ACTIVE", subject: "Physics" });
    const contains = { contains: "waves", mode: "insensitive" };
    expect(where.OR).toEqual([{ title: contains }, { course: { title: contains } }, { tutor: { displayName: contains } }]);
  });
});

describe("browseClasses", () => {
  it("counts the seats taken (paid, and holds still running) and never shows a negative", async () => {
    db.classSlot.findMany.mockResolvedValue([
      { id: "a", capacity: 3, _count: { bookings: 1 } },
      { id: "b", capacity: 2, _count: { bookings: 3 } },
    ]);
    const rows = await browseClasses({ q: "", subject: null, when: "any" }, now, 10);
    expect(rows.map((r) => [r.id, r.seatsLeft])).toEqual([["a", 2], ["b", 0]]);
    const query = db.classSlot.findMany.mock.calls[0][0];
    expect(query.take).toBe(10);
    expect(query.orderBy).toEqual({ startsAt: "asc" });
    expect(query.select._count.select.bookings.where).toEqual({
      OR: [{ status: "CONFIRMED" }, { status: "HELD", holdExpiresAt: { gt: now } }],
    });
    // Public fields only: no student, no booking details.
    expect(Object.keys(query.select).sort()).toEqual(["_count", "capacity", "course", "endsAt", "id", "priceBdt", "startsAt", "title", "tutor"]);
  });
});

describe("topTutors and subjectsWithClasses", () => {
  it("top tutors: listed, rated at least once, best first", async () => {
    db.tutorProfile.findMany.mockResolvedValue([]);
    await topTutors(3);
    expect(db.tutorProfile.findMany.mock.calls[0][0]).toMatchObject({
      where: { ...listed, reviewCount: { gt: 0 } },
      orderBy: [{ ratingAvg: { sort: "desc", nulls: "last" } }, { reviewCount: "desc" }],
      take: 3,
    });
  });

  it("subjects with a class coming up, in the usual subject order", async () => {
    db.course.findMany.mockResolvedValue([{ subject: "Physics" }, { subject: "Bangla" }]);
    expect(await subjectsWithClasses(now)).toEqual(["Bangla", "Physics"]);
    expect(db.course.findMany.mock.calls[0][0].where).toEqual({
      status: "ACTIVE",
      tutor: listed,
      classes: { some: { startsAt: { gt: now } } },
    });
  });
});
