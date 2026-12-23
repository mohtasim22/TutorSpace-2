import { afterEach, describe, expect, it, vi } from "vitest";
import { holdSeat } from "@/server/booking/hold";
import { toDhakaInput } from "@/lib/time";
import { makeClass, testDatabaseUrl } from "./fixtures";

// The tutor's change runs on the real test database; only the session and the mail are stand-ins.
const session = vi.hoisted(() => ({ requireRole: vi.fn() }));
vi.mock("@/lib/db", async () => ({ db: (await import("./fixtures")).testDb() }));
vi.mock("@/server/auth/session", () => session);
vi.mock("next/server", () => ({ after: () => undefined }));

const STUDENTS = 6;

describe.skipIf(!testDatabaseUrl)("moving a class while students book it, on a real database", () => {
  const cleanups: (() => Promise<void>)[] = [];
  afterEach(async () => {
    while (cleanups.length) await cleanups.pop()!();
  }, 60_000);

  it(`${STUDENTS} students book while the tutor moves the class: each agreed to the new time, or is told`, async () => {
    const { db } = await import("@/lib/db");
    const { updateClass } = await import("@/server/classes/classes");
    const fixture = await makeClass(db, STUDENTS, STUDENTS);
    cleanups.push(fixture.remove);
    session.requireRole.mockResolvedValue({ id: fixture.tutorUserId, role: "TUTOR" });

    const now = new Date();
    const newStart = toDhakaInput(new Date(now.getTime() + 48 * 60 * 60_000));
    const move = () =>
      updateClass(
        fixture.classId,
        { title: "Race class", description: "", startsAt: newStart, durationMinutes: "60", capacity: String(STUDENTS), priceBdt: "500" },
        now,
      );
    const book = (studentId: string) =>
      db.$transaction((tx) => holdSeat(tx, fixture.classId, studentId, now), { maxWait: 30_000, timeout: 30_000 });
    // The change is asked for in the middle of the bookings.
    const [first, second] = [fixture.studentIds.slice(0, 3), fixture.studentIds.slice(3)];
    const results = await Promise.all([...first.map(book), move(), ...second.map(book)]);
    expect(results.every((result) => result.ok)).toBe(true);

    const cls = await db.classSlot.findUniqueOrThrow({ where: { id: fixture.classId }, select: { startsAt: true } });
    const bookings = await db.booking.findMany({ where: { classId: fixture.classId }, select: { studentId: true, agreedStartsAt: true } });
    const told = await db.notification.findMany({ where: { userId: { in: fixture.studentIds } }, select: { userId: true } });
    expect(bookings).toHaveLength(STUDENTS);
    const oldTime = bookings.filter((b) => b.agreedStartsAt.getTime() !== cls.startsAt.getTime()).map((b) => b.studentId);
    expect(told.map((n) => n.userId).sort()).toEqual(oldTime.sort());
  }, 60_000);
});
