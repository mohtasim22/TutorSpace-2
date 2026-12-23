import { randomUUID } from "node:crypto";
import { PrismaNeon } from "@prisma/adapter-neon";
import { config } from "dotenv";
import { PrismaClient } from "@/generated/prisma/client";

// Tests in tests/db use a real database, because races only happen in a real one: the Neon
// "test" branch (TEST_DATABASE_URL), never live and never the laptop's dev data. Without it,
// they are skipped. .env is read into a copy, so other tests' environment stays untouched.
const env: Record<string, string | undefined> = { ...process.env };
config({ path: ".env", processEnv: env, quiet: true });
export const testDatabaseUrl = env.TEST_DATABASE_URL;

// The same transaction time limits as the app's client (src/lib/db.ts).
export function testDb() {
  return new PrismaClient({
    adapter: new PrismaNeon({ connectionString: testDatabaseUrl }),
    transactionOptions: { maxWait: 10_000, timeout: 15_000 },
  });
}

// A throwaway approved tutor, course and class starting tomorrow, plus students. Everything
// carries this run's own id, and remove() deletes only that.
export async function makeClass(db: PrismaClient, seats: number, students: number) {
  const run = randomUUID().slice(0, 8);
  const tutorUserId = `race-${run}-tutor`;
  const studentIds = Array.from({ length: students }, (_, i) => `race-${run}-student-${i}`);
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
      headline: "Race test",
      bio: "Made by a database test and removed after it.",
      qualification: "Test",
      subjects: ["Physics"],
      status: "APPROVED",
    },
    select: { id: true },
  });
  const course = await db.course.create({
    data: { tutorId: tutor.id, title: "Race course", subject: "Physics", description: "Race test." },
    select: { id: true },
  });
  const startsAt = new Date(Date.now() + 24 * 60 * 60_000);
  const endsAt = new Date(startsAt.getTime() + 60 * 60_000);
  const created = await db.classSlot.create({
    data: {
      courseId: course.id,
      tutorId: tutor.id,
      title: "Race class",
      startsAt,
      endsAt,
      capacity: seats,
      priceBdt: 500,
    },
    select: { id: true },
  });
  const classId = created.id;

  async function remove() {
    await db.review.deleteMany({ where: { booking: { classId } } });
    await db.payment.deleteMany({ where: { booking: { classId } } });
    await db.booking.deleteMany({ where: { classId } });
    await db.classSlot.deleteMany({ where: { id: classId } });
    await db.submission.deleteMany({ where: { homework: { courseId: course.id } } });
    await db.homework.deleteMany({ where: { courseId: course.id } });
    await db.material.deleteMany({ where: { courseId: course.id } }); // its quizzes go with it
    await db.course.deleteMany({ where: { id: course.id } });
    await db.tutorProfile.deleteMany({ where: { id: tutor.id } });
    await db.user.deleteMany({ where: { id: { in: [tutorUserId, ...studentIds] } } });
  }
  // What a booking made now would keep: the class's time as the student saw it.
  const agreed = { agreedStartsAt: startsAt, agreedEndsAt: endsAt };
  return { classId, agreed, courseId: course.id, tutorId: tutor.id, tutorUserId, studentIds, remove };
}
