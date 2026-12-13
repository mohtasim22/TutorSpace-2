import { beforeEach, describe, expect, it, vi } from "vitest";

// Stand-in for the database.
const db = vi.hoisted(() => ({ tutorProfile: { findMany: vi.fn(), findFirst: vi.fn() } }));
vi.mock("@/lib/db", () => ({ db }));

import { getPublicTutor, parseTutorFilters, searchTutors, tutorSearchWhere } from "@/server/tutors/public";

const now = new Date("2026-12-11T04:00:00Z");

beforeEach(() => {
  vi.clearAllMocks();
  db.tutorProfile.findMany.mockResolvedValue([]);
  db.tutorProfile.findFirst.mockResolvedValue(null);
});

describe("parseTutorFilters", () => {
  it("keeps a known subject and trims the search words", () => {
    expect(parseTutorFilters({ q: "  physics ", subject: "Physics" })).toEqual({ q: "physics", subject: "Physics" });
  });

  it("ignores an unknown subject, repeated values and very long text", () => {
    expect(parseTutorFilters({ subject: "Astrology" }).subject).toBeNull();
    expect(parseTutorFilters({ subject: ["Physics", "Biology"] }).subject).toBe("Physics");
    expect(parseTutorFilters({ q: "x".repeat(500) }).q).toHaveLength(60);
    expect(parseTutorFilters({})).toEqual({ q: "", subject: null });
  });
});

describe("tutorSearchWhere", () => {
  it("only ever shows approved tutors", () => {
    expect(tutorSearchWhere({ q: "", subject: null })).toEqual({ status: "APPROVED", user: { status: "ACTIVE" } });
  });

  it("matches a subject on the profile or on an active course, and words in the name, headline or a course title", () => {
    const where = tutorSearchWhere({ q: "mechanics", subject: "Physics" });
    expect(where.status).toBe("APPROVED");
    expect(where.AND).toEqual([
      {
        OR: [{ subjects: { has: "Physics" } }, { courses: { some: { status: "ACTIVE", subject: "Physics" } } }],
      },
      {
        OR: [
          { displayName: { contains: "mechanics", mode: "insensitive" } },
          { headline: { contains: "mechanics", mode: "insensitive" } },
          { courses: { some: { status: "ACTIVE", title: { contains: "mechanics", mode: "insensitive" } } } },
        ],
      },
    ]);
  });
});

describe("searchTutors", () => {
  it("returns only public fields and counts only classes that haven't started, in active courses", async () => {
    db.tutorProfile.findMany.mockResolvedValue([
      { id: "t1", displayName: "Nusrat", headline: "HSC Physics", subjects: ["Physics"], _count: { classes: 2 } },
    ]);
    await expect(searchTutors({ q: "", subject: null }, now)).resolves.toEqual([
      { id: "t1", displayName: "Nusrat", headline: "HSC Physics", subjects: ["Physics"], upcomingClasses: 2 },
    ]);
    const { select } = db.tutorProfile.findMany.mock.calls[0][0];
    expect(Object.keys(select)).not.toContain("userId");
    expect(Object.keys(select)).not.toContain("reviewNote");
    expect(select._count.select.classes.where).toEqual({ startsAt: { gt: now }, course: { status: "ACTIVE" } });
  });
});

describe("getPublicTutor", () => {
  it("finds approved tutors only, with active courses and classes that haven't started", async () => {
    await expect(getPublicTutor("t1", now)).resolves.toBeNull();
    const query = db.tutorProfile.findFirst.mock.calls[0][0];
    expect(query.where).toEqual({ id: "t1", status: "APPROVED", user: { status: "ACTIVE" } });
    expect(query.select.courses.where).toEqual({ status: "ACTIVE" });
    expect(query.select.courses.select.classes.where).toEqual({ startsAt: { gt: now } });
    expect(Object.keys(query.select)).not.toContain("userId");
  });
});