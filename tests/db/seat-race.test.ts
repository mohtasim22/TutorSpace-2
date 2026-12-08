import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { holdSeat } from "@/server/booking/hold";
import { makeClass, testDatabaseUrl, testDb } from "./fixtures";

const SEATS = 3;
const STUDENTS = 10;

describe.skipIf(!testDatabaseUrl)("the last seats, on a real database", () => {
  const db = testDb();
  let fixture: Awaited<ReturnType<typeof makeClass>>;

  beforeAll(async () => {
    fixture = await makeClass(db, SEATS, STUDENTS);
  }, 60_000);

  afterAll(async () => {
    await fixture?.remove();
    await db.$disconnect();
  }, 60_000);

  it(`${STUDENTS} students asking at the same moment for ${SEATS} seats: exactly ${SEATS} get one`, async () => {
    const now = new Date();
    const results = await Promise.all(
      fixture.studentIds.map((studentId) =>
        db.$transaction((tx) => holdSeat(tx, fixture.classId, studentId, now), { maxWait: 30_000, timeout: 30_000 }),
      ),
    );

    expect(results.filter((result) => result.ok)).toHaveLength(SEATS);
    expect(results.filter((result) => !result.ok && result.reason === "FULL")).toHaveLength(STUDENTS - SEATS);
    // And the database agrees: never more holds than seats.
    await expect(db.booking.count({ where: { classId: fixture.classId, status: "HELD" } })).resolves.toBe(SEATS);
  }, 60_000);
});
