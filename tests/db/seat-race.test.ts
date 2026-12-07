import { randomUUID } from "node:crypto";
import { PrismaNeon } from "@prisma/adapter-neon";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { holdSeat } from "@/server/booking/hold";

// A race only happens in a real database, so this test uses one: the Neon "test" branch
// (TEST_DATABASE_URL), never live and never the laptop's dev data. Without it, it is skipped.
// It reads .env into its own copy, so the other tests' environment stays untouched.
const env: Record<string, string | undefined> = { ...process.env };
config({ path: ".env", processEnv: env, quiet: true });
const url = env.TEST_DATABASE_URL;

const SEATS = 3;
const STUDENTS = 10;

describe.skipIf(!url)("the last seats, on a real database", () => {
  const db = new PrismaClient({ adapter: new PrismaNeon({ connectionString: url }) });
  // Everything this run makes is marked with its own id, and only that is removed after.
  const run = randomUUID().slice(0, 8);
  const tutorUserId = `race-${run}-tutor`;
  const studentIds = Array.from({ length: STUDENTS }, (_, i) => `race-${run}-student-${i}`);
  let tutorId = "";
  let courseId = "";
  let classId = "";

  beforeAll(async () => {
    await db.user.createMany({
      data: [
        { id: tutorUserId, name: "Race tutor", email: `${tutorUserId}@example.com`, role: "TUTOR" },
        ...studentIds.map((id) => ({ id, name: "Race student", email: `${id}@example.com` })),
      ],
    });
    const tutor = await db.tutorProfile.create({
      data: {
        userId: tutorUserId,
        displayName: "Race tutor",
        headline: "Seat-race test",
        bio: "Made by the seat-race test and removed after it.",
        qualification: "Test",
        subjects: ["Physics"],
        status: "APPROVED",
      },
      select: { id: true },
    });
    tutorId = tutor.id;
    const course = await db.course.create({
      data: { tutorId, title: "Race course", subject: "Physics", description: "Seat-race test." },
      select: { id: true },
    });
    courseId = course.id;
    const startsAt = new Date(Date.now() + 24 * 60 * 60_000);
    const created = await db.classSlot.create({
      data: {
        courseId,
        tutorId,
        title: "Race class",
        startsAt,
        endsAt: new Date(startsAt.getTime() + 60 * 60_000),
        capacity: SEATS,
        priceBdt: 500,
      },
      select: { id: true },
    });
    classId = created.id;
  }, 60_000);

  afterAll(async () => {
    if (classId) await db.booking.deleteMany({ where: { classId } });
    if (classId) await db.classSlot.deleteMany({ where: { id: classId } });
    if (courseId) await db.course.deleteMany({ where: { id: courseId } });
    if (tutorId) await db.tutorProfile.deleteMany({ where: { id: tutorId } });
    await db.user.deleteMany({ where: { id: { in: [tutorUserId, ...studentIds] } } });
    await db.$disconnect();
  }, 60_000);

  it(`${STUDENTS} students asking at the same moment for ${SEATS} seats: exactly ${SEATS} get one`, async () => {
    const now = new Date();
    const results = await Promise.all(
      studentIds.map((studentId) =>
        db.$transaction((tx) => holdSeat(tx, classId, studentId, now), { maxWait: 30_000, timeout: 30_000 }),
      ),
    );

    expect(results.filter((result) => result.ok)).toHaveLength(SEATS);
    expect(results.filter((result) => !result.ok && result.reason === "FULL")).toHaveLength(STUDENTS - SEATS);
    // And the database agrees: never more holds than seats.
    await expect(db.booking.count({ where: { classId, status: "HELD" } })).resolves.toBe(SEATS);
  }, 60_000);
});
