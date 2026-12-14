import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { SUBJECTS, type Subject } from "@/lib/subjects";
import { addDays, dhakaDayStart } from "@/lib/time";
import { seatTaking } from "@/server/booking/seats";
import { LISTED_TUTOR } from "@/server/tutors/rules";

// Public lists of classes (Browse classes, the home page). The same rules as a class's own
// public page: an approved, active tutor; an active course; a class that hasn't started; only
// public fields. A full class is still listed (marked Full), so students see what runs.

export const WHEN = ["any", "today", "week"] as const;
export type When = (typeof WHEN)[number];
export type ClassFilters = { q: string; subject: Subject | null; when: When };
export const BROWSE_LIMIT = 60;

// The address is typed by anyone: unknown values are ignored, words are trimmed and cut short.
export function parseClassFilters(params: Record<string, string | string[] | undefined>): ClassFilters {
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const subject = first(params.subject);
  const when = first(params.when);
  return {
    q: first(params.q).trim().slice(0, 60),
    subject: (SUBJECTS as readonly string[]).includes(subject) ? (subject as Subject) : null,
    when: (WHEN as readonly string[]).includes(when) ? (when as When) : "any",
  };
}

// "today": until midnight in Dhaka; "week": the next 7 days from now.
export function classBrowseWhere(filters: ClassFilters, now: Date): Prisma.ClassSlotWhereInput {
  const until = filters.when === "today" ? addDays(dhakaDayStart(now), 1) : filters.when === "week" ? addDays(now, 7) : null;
  const contains = { contains: filters.q, mode: "insensitive" } as const;
  return {
    startsAt: until ? { gt: now, lt: until } : { gt: now },
    course: { status: "ACTIVE", ...(filters.subject ? { subject: filters.subject } : {}) },
    tutor: LISTED_TUTOR,
    ...(filters.q
      ? { OR: [{ title: contains }, { course: { title: contains } }, { tutor: { displayName: contains } }] }
      : {}),
  };
}

export async function browseClasses(filters: ClassFilters, now: Date, limit = BROWSE_LIMIT) {
  const rows = await db.classSlot.findMany({
    where: classBrowseWhere(filters, now),
    orderBy: { startsAt: "asc" },
    take: limit,
    select: {
      id: true,
      title: true,
      startsAt: true,
      endsAt: true,
      capacity: true,
      priceBdt: true,
      course: { select: { title: true, subject: true } },
      tutor: { select: { id: true, displayName: true } },
      _count: { select: { bookings: { where: seatTaking(now) } } },
    },
  });
  return rows.map(({ _count, ...row }) => ({ ...row, seatsLeft: Math.max(0, row.capacity - _count.bookings) }));
}

export type BrowsedClass = Awaited<ReturnType<typeof browseClasses>>[number];

// The home page's "Coming up on the board": the next few classes, anyone's.
export function comingUp(now: Date, count = 4) {
  return browseClasses({ q: "", subject: null, when: "any" }, now, count);
}

// The best-rated listed tutors with at least one review (none rated yet: none shown).
export async function topTutors(count = 3) {
  return db.tutorProfile.findMany({
    where: { ...LISTED_TUTOR, reviewCount: { gt: 0 } },
    orderBy: [{ ratingAvg: { sort: "desc", nulls: "last" } }, { reviewCount: "desc" }],
    take: count,
    select: { id: true, displayName: true, headline: true, subjects: true, ratingAvg: true, reviewCount: true },
  });
}

// Subjects that have at least one class coming up, for the home page's shortcuts.
export async function subjectsWithClasses(now: Date): Promise<Subject[]> {
  const rows = await db.course.findMany({
    where: { status: "ACTIVE", tutor: LISTED_TUTOR, classes: { some: { startsAt: { gt: now } } } },
    distinct: ["subject"],
    select: { subject: true },
  });
  const found = new Set(rows.map((r) => r.subject));
  return SUBJECTS.filter((s) => found.has(s));
}
