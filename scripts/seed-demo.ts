// Fills the site with example tutors, courses and classes, so a visitor (or the defence panel)
// doesn't meet empty pages. The people are invented; the footer says the site is a demo.
//
//   npm run seed:demo                     → the development database (.env)
//   npm run seed:demo -- --live           → the live database (.env.live)
//   npm run seed:demo -- --remove [--live]  → takes the examples away again
//
// - Safe to run again: every row has a fixed id. What exists is left as it is (a class may
//   have students in it), and only what is missing is added.
// - Everything goes through the same checks as the website's own forms (the Zod schemas).
// - No reviews, bookings or payments are made up.
// - The example tutors have no password and can't sign in, except one, when
//   DEMO_TUTOR_PASSWORD is set in the same env file.
import { config } from "dotenv";
import { PrismaNeon } from "@prisma/adapter-neon";
import { hashPassword } from "better-auth/crypto";
import { PrismaClient } from "../src/generated/prisma/client";
import { classSchema, endTime } from "../src/server/classes/rules";
import { courseSchema } from "../src/server/courses/rules";
import { tutorProfileSchema } from "../src/server/tutors/rules";
import { COURSES, EXTRA_CLASSES, FIRST_DAY, LOGIN_TUTOR, TUTORS } from "./demo-data";

const live = process.argv.includes("--live");
const remove = process.argv.includes("--remove");
const env = config({ path: live ? ".env.live" : ".env", quiet: true }).parsed ?? {};
if (!env.DATABASE_URL) {
  console.error(`DATABASE_URL is missing in ${live ? ".env.live" : ".env"}.`);
  process.exit(1);
}
const db = new PrismaClient({
  adapter: new PrismaNeon({ connectionString: env.DATABASE_URL }),
  // A Neon database that was asleep needs a few seconds to wake up.
  transactionOptions: { maxWait: 20_000, timeout: 30_000 },
});

const emailOf = (key: string) => `demo-${key}@example.com`; // example.com is reserved: nobody's address

// "2026-12-27" + 8 days → "2027-01-04"
function dayAfter(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

function plannedClasses() {
  const weekly = COURSES.flatMap((course) =>
    course.topics.map(([title, description], week) => ({
      id: `demo-class-${course.key}-${week + 1}`,
      course: course.key,
      form: {
        title,
        description,
        startsAt: `${dayAfter(FIRST_DAY, course.day + (course.start + week) * 7)}T${course.time}`,
        durationMinutes: course.minutes,
        capacity: course.seats,
        priceBdt: course.price,
      },
    })),
  );
  const extra = EXTRA_CLASSES.map(({ course, ...form }, i) => ({ id: `demo-class-extra-${i + 1}`, course, form }));
  return [...weekly, ...extra];
}

async function seed(now: Date) {
  // Check everything first, so a mistake in the data stops the script before it writes a row.
  const tutors = TUTORS.map(({ key, ...form }) => ({ key, data: tutorProfileSchema.parse(form) }));
  const courses = COURSES.map((c) => ({
    key: c.key,
    tutor: c.tutor,
    data: courseSchema.parse({ title: c.title, subject: c.subject, description: c.description }),
  }));
  const classes = plannedClasses().map(({ id, course, form }) => {
    const { durationMinutes, ...data } = classSchema.parse(form);
    const tutor = courses.find((c) => c.key === course)?.tutor;
    if (!tutor) throw new Error(`Class ${id}: unknown course ${course}`);
    return { ...data, id, tutor, endsAt: endTime(data.startsAt, durationMinutes), courseId: `demo-course-${course}` };
  });
  for (const a of classes) {
    const clash = classes.find((b) => b.id !== a.id && b.tutor === a.tutor && b.startsAt < a.endsAt && a.startsAt < b.endsAt);
    if (clash) throw new Error(`${a.id} and ${clash.id}: the same tutor at the same time`);
  }

  const added = await db.$transaction(async (tx) => {
    const users = await tx.user.createMany({
      data: tutors.map((t) => ({ id: `demo-user-${t.key}`, name: t.data.displayName, email: emailOf(t.key), role: "TUTOR" as const })),
      skipDuplicates: true,
    });
    await tx.tutorProfile.createMany({
      data: tutors.map((t) => ({ ...t.data, id: `demo-tutor-${t.key}`, userId: `demo-user-${t.key}`, status: "APPROVED" as const, reviewedAt: now })),
      skipDuplicates: true,
    });
    const newCourses = await tx.course.createMany({
      data: courses.map((c) => ({ ...c.data, id: `demo-course-${c.key}`, tutorId: `demo-tutor-${c.tutor}` })),
      skipDuplicates: true,
    });
    const newClasses = await tx.classSlot.createMany({
      data: classes
        .filter((c) => c.startsAt > now) // a class is never made in the past
        .map(({ tutor, ...c }) => ({ ...c, tutorId: `demo-tutor-${tutor}` })),
      skipDuplicates: true,
    });
    return { users: users.count, courses: newCourses.count, classes: newClasses.count };
  });
  console.log(`Added ${added.users} tutors, ${added.courses} courses and ${added.classes} classes.`);

  const password = env.DEMO_TUTOR_PASSWORD;
  if (!password) return console.log("DEMO_TUTOR_PASSWORD is not set: no example tutor can sign in.");
  if (password.length < 8) throw new Error("DEMO_TUTOR_PASSWORD needs at least 8 characters.");
  const userId = `demo-user-${LOGIN_TUTOR}`;
  const hash = await hashPassword(password);
  await db.account.upsert({
    where: { id: `demo-account-${LOGIN_TUTOR}` },
    create: { id: `demo-account-${LOGIN_TUTOR}`, accountId: userId, providerId: "credential", userId, password: hash },
    update: { password: hash },
    select: { id: true },
  });
  console.log(`${emailOf(LOGIN_TUTOR)} can sign in with DEMO_TUTOR_PASSWORD.`);
}

// Only the examples, and only those nobody has used: a class with any booking stays, and so do
// its course and its tutor.
async function takeAway() {
  const demo = { startsWith: "demo-" };
  const classes = await db.classSlot.deleteMany({ where: { id: demo, bookings: { none: {} } } });
  const courses = await db.course.deleteMany({
    where: { id: demo, classes: { none: {} }, materials: { none: {} }, homework: { none: {} }, announcements: { none: {} }, quizzes: { none: {} } },
  });
  const users = await db.user.deleteMany({
    where: { id: demo, tutorProfile: { courses: { none: {} }, classes: { none: {} }, reviews: { none: {} } } },
  });
  const left = await db.user.count({ where: { id: demo } });
  console.log(`Removed ${classes.count} classes, ${courses.count} courses and ${users.count} tutors. Still in use: ${left} tutors.`);
}

async function main() {
  console.log(`${live ? "LIVE" : "Development"} database: ${new URL(env.DATABASE_URL).host}`);
  await (remove ? takeAway() : seed(new Date()));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
