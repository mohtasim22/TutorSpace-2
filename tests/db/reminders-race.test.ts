import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { makeClass, testDatabaseUrl } from "./fixtures";

// The reminders run on the real test database. cron-job.org may call the cron address again
// before the last call has finished (a slow run, a retry), so several runs can overlap. Each
// reminder must still go out once: the run that CLAIMS a class or a homework (a conditional
// update of reminderSentAt) is the only one that notifies.
vi.mock("@/lib/db", async () => ({ db: (await import("./fixtures")).testDb() }));

const STUDENTS = 3;
const RUNS = 3;

describe.skipIf(!testDatabaseUrl)("reminders, on a real database", () => {
  let fixture: Awaited<ReturnType<typeof makeClass>>;
  let db: Awaited<typeof import("@/lib/db")>["db"];
  let homeworkId: string;
  const now = new Date();

  beforeAll(async () => {
    db = (await import("@/lib/db")).db;
    fixture = await makeClass(db, STUDENTS, STUDENTS);
    // The class starts in 20 minutes; the homework is due in 12 hours.
    const startsAt = new Date(now.getTime() + 20 * 60_000);
    await db.classSlot.update({
      where: { id: fixture.classId },
      data: { startsAt, endsAt: new Date(startsAt.getTime() + 60 * 60_000) },
      select: { id: true },
    });
    await db.booking.createMany({
      data: fixture.studentIds.map((studentId) => ({
        classId: fixture.classId,
        studentId,
        status: "CONFIRMED" as const,
        priceBdt: 500,
        ...fixture.agreed,
        holdExpiresAt: now,
        confirmedAt: now,
      })),
    });
    const homework = await db.homework.create({
      data: {
        courseId: fixture.courseId,
        title: "Race homework",
        instructions: "Made by a database test.",
        dueAt: new Date(now.getTime() + 12 * 60 * 60_000),
      },
      select: { id: true },
    });
    homeworkId = homework.id;
  }, 60_000);

  afterAll(async () => {
    await fixture?.remove(); // notifications go with the accounts
    await db.$disconnect();
  }, 60_000);

  it(`${RUNS} cron runs at the same moment: each person is reminded once`, async () => {
    const { runReminders } = await import("@/server/reminders/reminders");
    const runs = await Promise.all(Array.from({ length: RUNS }, () => runReminders(now)));

    const people = [...fixture.studentIds, fixture.tutorUserId];
    const notes = await db.notification.findMany({
      where: { userId: { in: people } },
      select: { userId: true, link: true },
    });
    const classNotes = notes.filter((n) => n.link === `/live/${fixture.classId}`);
    const homeworkNotes = notes.filter((n) => n.link === `/courses/${fixture.courseId}/homework/${homeworkId}`);

    // The class: every paid student and the tutor, once each.
    expect(classNotes.map((n) => n.userId).sort()).toEqual([...people].sort());
    // The homework: every student who hasn't handed it in, once each (not the tutor).
    expect(homeworkNotes.map((n) => n.userId).sort()).toEqual([...fixture.studentIds].sort());

    // One email per notification for our rows, across all the runs together.
    const addresses = new Set(people.map((id) => `${id}@example.com`));
    const ours = runs.flatMap((run) => run.emails).filter((email) => addresses.has(email.to));
    expect(ours).toHaveLength(people.length + STUDENTS);

    const claimed = await db.classSlot.findUnique({ where: { id: fixture.classId }, select: { reminderSentAt: true } });
    expect(claimed?.reminderSentAt).not.toBeNull();
  }, 60_000);
});
