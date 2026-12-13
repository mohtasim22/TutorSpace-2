import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { SUBJECTS, type Subject } from "@/lib/subjects";
import { LISTED_TUTOR } from "@/server/tutors/rules";

// Public pages: anyone may read them, signed in or not. So they show only approved
// tutors, only active courses, only classes that haven't started, and only public
// fields (never the account, the email or the admin's review note).

export type TutorFilters = { q: string; subject: Subject | null };

// The address (?q=…&subject=…) is typed by anyone, so it is cleaned before use:
// an unknown subject is ignored and the search words are trimmed and cut short.
export function parseTutorFilters(params: Record<string, string | string[] | undefined>): TutorFilters {
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const subject = first(params.subject);
  return {
    q: first(params.q).trim().slice(0, 60),
    subject: (SUBJECTS as readonly string[]).includes(subject) ? (subject as Subject) : null,
  };
}

export function tutorSearchWhere(filters: TutorFilters): Prisma.TutorProfileWhereInput {
  const contains = { contains: filters.q, mode: "insensitive" } as const;
  const conditions: Prisma.TutorProfileWhereInput[] = [];
  // A subject matches the tutor's profile or one of their active courses.
  if (filters.subject) {
    conditions.push({
      OR: [{ subjects: { has: filters.subject } }, { courses: { some: { status: "ACTIVE", subject: filters.subject } } }],
    });
  }
  // Words match the tutor's name, headline, or the title of one of their active courses.
  if (filters.q) {
    conditions.push({
      OR: [
        { displayName: contains },
        { headline: contains },
        { courses: { some: { status: "ACTIVE", title: contains } } },
      ],
    });
  }
  return conditions.length > 0 ? { ...LISTED_TUTOR, AND: conditions } : { ...LISTED_TUTOR };
}

export const SEARCH_LIMIT = 50;

export async function searchTutors(filters: TutorFilters, now: Date) {
  const tutors = await db.tutorProfile.findMany({
    where: tutorSearchWhere(filters),
    orderBy: { displayName: "asc" },
    take: SEARCH_LIMIT,
    select: {
      id: true,
      displayName: true,
      headline: true,
      subjects: true,
      ratingAvg: true,
      reviewCount: true,
      _count: { select: { classes: { where: { startsAt: { gt: now }, course: { status: "ACTIVE" } } } } },
    },
  });
  return tutors.map(({ _count, ...tutor }) => ({ ...tutor, upcomingClasses: _count.classes }));
}

// One approved tutor's public page: the profile, their active courses, and the classes
// in them that haven't started yet. Anything else gives "not found".
export async function getPublicTutor(id: string, now: Date) {
  return db.tutorProfile.findFirst({
    where: { id, ...LISTED_TUTOR },
    select: {
      id: true,
      displayName: true,
      headline: true,
      bio: true,
      qualification: true,
      subjects: true,
      ratingAvg: true,
      reviewCount: true,
      courses: {
        where: { status: "ACTIVE" },
        orderBy: { title: "asc" },
        select: {
          id: true,
          title: true,
          subject: true,
          description: true,
          classes: {
            where: { startsAt: { gt: now } },
            orderBy: { startsAt: "asc" },
            select: { id: true, title: true, startsAt: true, endsAt: true, capacity: true, priceBdt: true },
          },
        },
      },
    },
  });
}