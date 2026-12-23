import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { makeClass, testDatabaseUrl } from "./fixtures";

// The reviews run on the real test database. Only the session is a stand-in.
vi.mock("@/lib/db", async () => ({ db: (await import("./fixtures")).testDb() }));
vi.mock("@/server/auth/session", () => ({ requireRole: vi.fn() }));

const STUDENTS = 6;
const RATINGS = [5, 4, 3, 5, 2, 4]; // average 23 / 6

describe.skipIf(!testDatabaseUrl)("rating a tutor, on a real database", () => {
  let fixture: Awaited<ReturnType<typeof makeClass>>;
  let db: Awaited<typeof import("@/lib/db")>["db"];

  beforeAll(async () => {
    db = (await import("@/lib/db")).db;
    fixture = await makeClass(db, STUDENTS, STUDENTS);
    await db.booking.createMany({
      data: fixture.studentIds.map((studentId) => ({
        classId: fixture.classId,
        studentId,
        status: "CONFIRMED" as const,
        priceBdt: 500,
        ...fixture.agreed,
        holdExpiresAt: new Date(),
        confirmedAt: new Date(),
      })),
    });
  }, 60_000);

  afterAll(async () => {
    await db.notification.deleteMany({ where: { userId: { startsWith: "race-" }, link: { contains: fixture?.tutorId ?? "none" } } });
    await fixture?.remove();
    await db.$disconnect();
  }, 60_000);

  it(`${STUDENTS} students rate the same tutor at the same moment: every review counts`, async () => {
    const { saveReviewFor } = await import("@/server/reviews/reviews");
    const bookings = await db.booking.findMany({ where: { classId: fixture.classId }, select: { id: true, studentId: true } });
    const afterClass = new Date(Date.now() + 3 * 24 * 60 * 60_000); // the class (tomorrow) has ended by then

    const results = await Promise.all(
      bookings.map((booking, i) =>
        saveReviewFor({ id: booking.studentId, name: "Race student" }, booking.id, { rating: RATINGS[i], comment: "" }, afterClass),
      ),
    );
    expect(results.every((result) => result.ok)).toBe(true);

    const profile = await db.tutorProfile.findUnique({
      where: { id: fixture.tutorId },
      select: { ratingAvg: true, reviewCount: true },
    });
    expect(profile?.reviewCount).toBe(STUDENTS);
    expect(profile?.ratingAvg).toBeCloseTo(RATINGS.reduce((a, b) => a + b, 0) / STUDENTS, 5);
  }, 60_000);
});
