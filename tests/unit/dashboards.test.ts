import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireRole, db } = vi.hoisted(() => ({
  requireRole: vi.fn(),
  db: {
    booking: { findMany: vi.fn() },
    classSlot: { findMany: vi.fn() },
    homework: { findMany: vi.fn() },
    quizReport: { findMany: vi.fn() },
    course: { findMany: vi.fn() },
    material: { findMany: vi.fn() },
    tutorProfile: { findUnique: vi.fn() },
    review: { findMany: vi.fn(), groupBy: vi.fn() },
  },
}));
vi.mock("@/server/auth/session", () => ({ requireRole }));
vi.mock("@/lib/db", () => ({ db }));

import { BOOKINGS_LIMIT, listBookingsForAdmin, readBookingFilters } from "@/server/admin/bookings";
import { studentWeek, tutorWeek } from "@/server/schedule/schedule";
import { listMyCourseSpaces, recentNotes } from "@/server/student/courses";
import { tutorHome } from "@/server/tutors/dashboard";
import { myReviews } from "@/server/tutors/my-reviews";

const now = new Date("2026-12-13T15:00:00Z");
const start = new Date("2026-12-11T18:00:00Z");
const held = { status: "HELD", holdExpiresAt: { gt: now } };
const user = { STUDENT: { id: "s1", role: "STUDENT" }, TUTOR: { id: "t1", role: "TUTOR" }, ADMIN: { id: "a1", role: "ADMIN" } };

beforeEach(() => {
  vi.clearAllMocks();
  requireRole.mockImplementation(async (role: keyof typeof user) => user[role]);
  for (const table of Object.values(db)) for (const fn of Object.values(table)) fn.mockResolvedValue([]);
  db.tutorProfile.findUnique.mockResolvedValue(null);
});

describe("each page reads only the signed-in person's own data, after the role check", () => {
  it("refuses the wrong role before touching the database", async () => {
    requireRole.mockRejectedValue(new Error("REDIRECT"));
    for (const call of [
      () => studentWeek(start, now),
      () => tutorWeek(start, now),
      () => listMyCourseSpaces(now),
      () => recentNotes(now),
      () => tutorHome(now),
      () => myReviews(),
      () => listBookingsForAdmin({ q: "", status: null }),
    ]) {
      await expect(call()).rejects.toThrow("REDIRECT");
    }
    for (const table of Object.values(db)) for (const fn of Object.values(table)) expect(fn).not.toHaveBeenCalled();
  });

  it("student week: own paid bookings and running holds, in that week only", async () => {
    db.booking.findMany.mockResolvedValue([
      { id: "b1", status: "HELD", class: { id: "c1", title: "Waves", startsAt: start } },
    ]);
    const rows = await studentWeek(start, now);
    expect(requireRole).toHaveBeenCalledWith("STUDENT");
    const { where } = db.booking.findMany.mock.calls[0][0];
    expect(where).toEqual({
      studentId: "s1",
      class: { startsAt: { gte: start, lt: new Date("2026-12-18T18:00:00Z") } },
      OR: [{ status: { in: ["CONFIRMED", "COMPLETED"] } }, held],
    });
    expect(rows).toEqual([{ id: "c1", title: "Waves", startsAt: start, bookingStatus: "HELD" }]);
  });

  it("tutor week: own classes, paid names apart from held seats", async () => {
    db.classSlot.findMany.mockResolvedValue([
      {
        id: "c1",
        capacity: 3,
        bookings: [
          { status: "CONFIRMED", student: { name: "Rafi Ahmed" } },
          { status: "HELD", student: { name: "Nadia Islam" } },
        ],
      },
    ]);
    const rows = await tutorWeek(start, now);
    expect(db.classSlot.findMany.mock.calls[0][0].where).toMatchObject({ tutor: { userId: "t1" } });
    expect(rows).toEqual([{ id: "c1", capacity: 3, students: ["Rafi Ahmed"], held: 1 }]);
  });

  it("my courses: only courses with a paid class of mine; counts are passed through", async () => {
    db.course.findMany.mockResolvedValue([
      { id: "k1", title: "Physics", _count: { materials: 2, homework: 1, quizzes: 0 }, classes: [] },
    ]);
    const rows = await listMyCourseSpaces(now);
    expect(db.course.findMany.mock.calls[0][0].where).toEqual({
      classes: { some: { bookings: { some: { studentId: "s1", status: { in: ["CONFIRMED", "COMPLETED"] } } } } },
    });
    expect(rows).toEqual([{ id: "k1", title: "Physics", notes: 2, homework: 1, quizzes: 0, nextClass: null }]);
  });

  it("tutor home: own classes, own homework to grade, reports on own class quizzes", async () => {
    db.classSlot.findMany.mockResolvedValue([{ id: "c1", capacity: 2, _count: { bookings: 2 } }]);
    db.homework.findMany.mockResolvedValue([{ id: "h1", _count: { submissions: 3 } }]);
    const home = await tutorHome(now);
    const mine = { tutor: { userId: "t1" } };
    expect(db.classSlot.findMany.mock.calls[0][0].where).toMatchObject(mine);
    expect(db.homework.findMany.mock.calls[0][0].where).toMatchObject({ course: mine });
    expect(db.quizReport.findMany.mock.calls[0][0].where).toMatchObject({ quiz: { kind: "COURSE", course: mine } });
    expect(home.classes).toEqual([{ id: "c1", capacity: 2, taken: 2 }]);
    expect(home.toGrade).toEqual([{ id: "h1", waiting: 3 }]);
  });

  it("my reviews: visible ones only, first names, and every star from 5 to 1", async () => {
    db.tutorProfile.findUnique.mockResolvedValue({ id: "p1", ratingAvg: 4.5, reviewCount: 2 });
    db.review.findMany.mockResolvedValue([
      { id: "r1", rating: 5, student: { name: "Rafi Ahmed" }, booking: { class: { title: "Waves" } } },
    ]);
    db.review.groupBy.mockResolvedValue([
      { rating: 5, _count: { _all: 1 } },
      { rating: 4, _count: { _all: 1 } },
    ]);
    const data = await myReviews();
    expect(db.review.findMany.mock.calls[0][0].where).toEqual({ tutorId: "p1", status: "VISIBLE" });
    expect(data?.stars.map((s) => s.count)).toEqual([1, 1, 0, 0, 0]);
    expect(data?.reviews[0]).toEqual({ id: "r1", rating: 5, firstName: "Rafi", classTitle: "Waves" });
    expect(JSON.stringify(data)).not.toContain("Ahmed");
  });

  it("no tutor profile yet: no reviews", async () => {
    expect(await myReviews()).toBeNull();
    expect(db.review.findMany).not.toHaveBeenCalled();
  });
});

describe("admin bookings", () => {
  it("reads known statuses only and trims the search", () => {
    expect(readBookingFilters({ q: "  rafi ", status: "HELD" })).toEqual({ q: "rafi", status: "HELD" });
    expect(readBookingFilters({ q: "x".repeat(200), status: "PAID" })).toEqual({ q: "x".repeat(100), status: null });
  });

  it("filters by status and words, newest first, with chosen fields only", async () => {
    await listBookingsForAdmin({ q: "waves", status: "CONFIRMED" });
    expect(requireRole).toHaveBeenCalledWith("ADMIN");
    const args = db.booking.findMany.mock.calls[0][0];
    const contains = { contains: "waves", mode: "insensitive" };
    expect(args.where).toEqual({ status: "CONFIRMED", OR: [{ student: { name: contains } }, { class: { title: contains } }] });
    expect(args.take).toBe(BOOKINGS_LIMIT);
    expect(args.select.student).toEqual({ select: { id: true, name: true } });
    expect(JSON.stringify(args.select)).not.toMatch(/email|phone|tranId|valId/);
  });

  it("no filters: every booking", async () => {
    await listBookingsForAdmin({ q: "", status: null });
    expect(db.booking.findMany.mock.calls[0][0].where).toEqual({});
  });
});
