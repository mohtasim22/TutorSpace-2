import { beforeEach, describe, expect, it, vi } from "vitest";

// Stand-ins for the tutor check and the database. A transaction runs on the same stand-in.
const db = vi.hoisted(() => {
  const db = {
    tutorProfile: { findUnique: vi.fn() },
    course: { findFirst: vi.fn() },
    classSlot: { create: vi.fn(), findFirst: vi.fn(), findUniqueOrThrow: vi.fn(), findMany: vi.fn(), updateMany: vi.fn(), delete: vi.fn() },
    booking: { count: vi.fn(), deleteMany: vi.fn(), findMany: vi.fn() },
    notification: { createMany: vi.fn() },
    payment: { count: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  };
  db.$transaction.mockImplementation((work: (tx: typeof db) => unknown) => work(db));
  return db;
});
const { requireRole } = vi.hoisted(() => ({ requireRole: vi.fn() }));
vi.mock("@/server/auth/session", () => ({ requireRole }));
vi.mock("@/lib/db", () => ({ db }));
// "After the reply" runs at once here, and the mail server is a stand-in.
const { sendEmail } = vi.hoisted(() => ({ sendEmail: vi.fn() }));
vi.mock("next/server", () => ({ after: (work: () => unknown) => work() }));
vi.mock("@/lib/email", async (original) => ({ ...(await original<typeof import("@/lib/email")>()), sendEmail }));

import { createClass, deleteClass, listCourseClasses, updateClass } from "@/server/classes/classes";
import { classSchema, endTime, hasStarted } from "@/server/classes/rules";

// "Now" in these tests: Fri 11 Dec 2026, 10:00 am in Dhaka (04:00 UTC).
const now = new Date("2026-12-11T04:00:00Z");
const valid = {
  title: "Newton's laws",
  description: "",
  startsAt: "2026-12-13T18:00", // Sun 13 Dec, 6:00 pm in Dhaka
  durationMinutes: "90",
  capacity: "5",
  priceBdt: "500",
};

beforeEach(() => {
  vi.clearAllMocks();
  requireRole.mockResolvedValue({ id: "user1", role: "TUTOR" });
  db.tutorProfile.findUnique.mockResolvedValue({ id: "tutor1", status: "APPROVED" });
  db.course.findFirst.mockResolvedValue({ id: "course1" });
  db.classSlot.create.mockResolvedValue({ id: "class1" });
  // An existing class that starts on Sun 13 Dec, so it has not started yet.
  db.classSlot.findFirst.mockResolvedValue({ courseId: "course1", startsAt: new Date("2026-12-13T12:00:00Z") });
  db.classSlot.findUniqueOrThrow.mockResolvedValue({
    startsAt: new Date("2026-12-13T12:00:00Z"),
    endsAt: new Date("2026-12-13T13:30:00Z"),
  });
  db.booking.findMany.mockResolvedValue([]);
  db.classSlot.updateMany.mockResolvedValue({ count: 1 });
  db.classSlot.delete.mockResolvedValue({ id: "class1" });
  db.booking.count.mockResolvedValue(0);
  db.booking.deleteMany.mockResolvedValue({ count: 0 });
  db.payment.count.mockResolvedValue(0);
  db.$queryRaw.mockResolvedValue([{ id: "class1" }]);
});

describe("classSchema", () => {
  it("reads the form: Dhaka time becomes UTC, numbers are converted, an empty description is none", () => {
    expect(classSchema.parse(valid)).toEqual({
      title: "Newton's laws",
      description: null,
      startsAt: new Date("2026-12-13T12:00:00Z"),
      durationMinutes: 90,
      capacity: 5,
      priceBdt: 500,
    });
  });

  it("keeps the limits: 15 minutes to 4 hours, 1 to 50 seats, ৳10 to ৳50,000 in whole taka", () => {
    const refused = (change: Partial<typeof valid>) => !classSchema.safeParse({ ...valid, ...change }).success;
    expect(refused({ durationMinutes: "10" })).toBe(true);
    expect(refused({ durationMinutes: "241" })).toBe(true);
    expect(refused({ capacity: "0" })).toBe(true);
    expect(refused({ capacity: "51" })).toBe(true);
    expect(refused({ priceBdt: "9" })).toBe(true);
    expect(refused({ priceBdt: "10.5" })).toBe(true);
    expect(refused({ priceBdt: "50001" })).toBe(true);
    expect(refused({ capacity: "1", priceBdt: "10", durationMinutes: "15" })).toBe(false);
  });

  it("refuses a start that is not a real date and time", () => {
    expect(classSchema.safeParse({ ...valid, startsAt: "" }).success).toBe(false);
    expect(classSchema.safeParse({ ...valid, startsAt: "2026-02-30T10:00" }).success).toBe(false);
  });
});

describe("the lock", () => {
  it("locks a class at the exact moment it starts", () => {
    const start = new Date("2026-12-13T12:00:00Z");
    expect(hasStarted(start, new Date(start.getTime() - 1))).toBe(false);
    expect(hasStarted(start, start)).toBe(true);
  });

  it("works out the end from the start and the length", () => {
    expect(endTime(new Date("2026-12-13T12:00:00Z"), 90)).toEqual(new Date("2026-12-13T13:30:00Z"));
  });
});

describe("createClass", () => {
  it("creates the class on the tutor's own active course, with the end worked out", async () => {
    await expect(createClass("course1", valid, now)).resolves.toEqual({ ok: true, id: "class1", courseId: "course1" });
    expect(db.course.findFirst.mock.calls[0][0].where).toEqual({ id: "course1", tutorId: "tutor1", status: "ACTIVE" });
    expect(db.classSlot.create.mock.calls[0][0].data).toMatchObject({
      courseId: "course1",
      tutorId: "tutor1",
      endsAt: new Date("2026-12-13T13:30:00Z"),
    });
  });

  it("refuses a class in the past", async () => {
    const result = await createClass("course1", { ...valid, startsAt: "2026-12-11T09:00" }, now);
    expect(result).toMatchObject({ ok: false, fieldErrors: { startsAt: ["Pick a time in the future."] } });
    expect(db.classSlot.create).not.toHaveBeenCalled();
  });

  it("refuses another tutor's course or an archived one", async () => {
    db.course.findFirst.mockResolvedValue(null);
    await expect(createClass("course2", valid, now)).resolves.toMatchObject({ ok: false });
    expect(db.classSlot.create).not.toHaveBeenCalled();
  });

  it("refuses a tutor who is not approved", async () => {
    db.tutorProfile.findUnique.mockResolvedValue({ id: "tutor1", status: "REJECTED" });
    await expect(createClass("course1", valid, now)).resolves.toMatchObject({ ok: false });
    expect(db.classSlot.create).not.toHaveBeenCalled();
  });
});

describe("updateClass", () => {
  it("puts the lock inside the update: only the tutor's class, only before it starts", async () => {
    await expect(updateClass("class1", valid, now)).resolves.toMatchObject({ ok: true });
    expect(db.classSlot.updateMany.mock.calls[0][0].where).toEqual({
      id: "class1",
      tutorId: "tutor1",
      startsAt: { gt: now },
    });
  });

  it("a class moved to another time gets its 30-minute reminder again; same time, no change", async () => {
    await updateClass("class1", valid, now);
    expect(db.classSlot.updateMany.mock.calls[0][0].data).not.toHaveProperty("reminderSentAt");
    db.classSlot.findUniqueOrThrow.mockResolvedValue({
      startsAt: new Date("2026-12-13T11:00:00Z"),
      endsAt: new Date("2026-12-13T12:30:00Z"),
    });
    await updateClass("class1", valid, now);
    expect(db.classSlot.updateMany.mock.calls[1][0].data).toMatchObject({ reminderSentAt: null });
  });

  it("refuses to change a class that has started", async () => {
    db.classSlot.findFirst.mockResolvedValue({ courseId: "course1", startsAt: new Date("2026-12-11T03:30:00Z") });
    await expect(updateClass("class1", valid, now)).resolves.toMatchObject({
      ok: false,
      message: "This class has started, so it can't be changed or deleted.",
    });
    expect(db.classSlot.updateMany).not.toHaveBeenCalled();
  });
    it("says the class has started even when the form still sends its old start time", async () => {
    // The real case: the tutor opened the edit page before the start and saves after it.
    db.classSlot.findFirst.mockResolvedValue({ courseId: "course1", startsAt: new Date("2026-12-11T03:30:00Z") });
    const result = await updateClass("class1", { ...valid, startsAt: "2026-12-11T09:30" }, now);
    expect(result).toMatchObject({ ok: false, message: "This class has started, so it can't be changed or deleted." });
    expect(db.classSlot.updateMany).not.toHaveBeenCalled();
  });
  it("refuses to move a class into the past", async () => {
    const result = await updateClass("class1", { ...valid, startsAt: "2026-12-10T18:00" }, now);
    expect(result).toMatchObject({ ok: false, fieldErrors: { startsAt: ["Pick a time in the future."] } });
    expect(db.classSlot.updateMany).not.toHaveBeenCalled();
  });

  it("locks the class row, then refuses a room limit below the seats already taken", async () => {
    db.booking.count.mockResolvedValue(3);
    const result = await updateClass("class1", { ...valid, capacity: "2" }, now);
    expect(result).toMatchObject({
      ok: false,
      fieldErrors: { capacity: ["3 seats are already taken, so the room limit can't be lower than 3."] },
    });
    expect(db.$queryRaw).toHaveBeenCalled();
    expect(db.classSlot.updateMany).not.toHaveBeenCalled();
  });

  it("counts paid seats and holds that haven't run out", async () => {
    db.booking.count.mockResolvedValue(5);
    await expect(updateClass("class1", valid, now)).resolves.toMatchObject({ ok: true });
    expect(db.booking.count.mock.calls[0][0].where).toEqual({
      classId: "class1",
      OR: [{ status: "CONFIRMED" }, { status: "HELD", holdExpiresAt: { gt: now } }],
    });
  });

  it("refuses if the class starts between the check and the write", async () => {
    db.classSlot.updateMany.mockResolvedValue({ count: 0 });
    await expect(updateClass("class1", valid, now)).resolves.toMatchObject({ ok: false });
  });
});

describe("updateClass: changing the time of a class students have booked", () => {
  const seat = (id: string, status: string, agreedStart = "2026-12-13T12:00:00Z", agreedEnd = "2026-12-13T13:30:00Z") => ({
    status,
    agreedStartsAt: new Date(agreedStart),
    agreedEndsAt: new Date(agreedEnd),
    student: { id, name: `Student ${id}`, email: `${id}@example.com` },
  });
  const written = () => db.notification.createMany.mock.calls.flatMap((call) => call[0].data as { userId: string; message: string; link: string }[]);

  beforeEach(() => {
    db.booking.count.mockResolvedValue(2);
    db.booking.findMany.mockResolvedValue([seat("paid", "CONFIRMED"), seat("held", "HELD")]);
  });

  it("tells every seat the new time: a paid one about the full refund, an unpaid hold to check first", async () => {
    await expect(updateClass("class1", { ...valid, startsAt: "2026-12-13T19:00" }, now)).resolves.toMatchObject({ ok: true });
    expect(written()).toEqual([
      {
        userId: "paid",
        link: "/student/bookings",
        message:
          "The tutor changed the time of Newton's laws. It is now Sun 13 Dec · 7:00 pm to 8:30 pm. You can cancel for a full refund until the class starts.",
      },
      {
        userId: "held",
        link: "/student/bookings",
        message:
          "The tutor changed the time of Newton's laws. It is now Sun 13 Dec · 7:00 pm to 8:30 pm. Check the new time before you pay.",
      },
    ]);
    expect(sendEmail.mock.calls.map((call) => call[0].to)).toEqual(["paid@example.com", "held@example.com"]);
    expect(sendEmail.mock.calls[0][0].text).toContain("It was: Sun 13 Dec · 6:00 pm to 7:30 pm");
    // Only seats that count now, and only active students.
    expect(db.booking.findMany.mock.calls[0][0].where).toEqual({
      classId: "class1",
      OR: [{ status: "CONFIRMED" }, { status: "HELD", holdExpiresAt: { gt: now } }],
      student: { status: "ACTIVE" },
    });
  });

  it("a new length alone is told too; a new title, price or room limit is not", async () => {
    await updateClass("class1", { ...valid, durationMinutes: "60" }, now);
    expect(written()).toHaveLength(2);
    vi.clearAllMocks();
    await updateClass("class1", { ...valid, title: "Newton again", priceBdt: "600", capacity: "9" }, now);
    expect(written()).toEqual([]);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("changed back to the time a student booked: told so, without promising a refund", async () => {
    db.classSlot.findUniqueOrThrow.mockResolvedValue({
      startsAt: new Date("2026-12-13T11:00:00Z"),
      endsAt: new Date("2026-12-13T12:30:00Z"),
    });
    db.booking.findMany.mockResolvedValue([seat("paid", "CONFIRMED")]);
    await updateClass("class1", valid, now);
    expect(written()[0].message).toMatch(/That is the time you booked\.$/);
  });

  it("can't be moved earlier to less than 24 hours away; exactly 24 hours, or later in the day, is fine", async () => {
    // "Now" is Fri 11 Dec, 10:00 am in Dhaka.
    const move = (startsAt: string) => updateClass("class1", { ...valid, startsAt }, now);
    await expect(move("2026-12-12T09:59")).resolves.toMatchObject({
      ok: false,
      fieldErrors: { startsAt: [expect.stringContaining("less than 24 hours")] },
    });
    expect(db.classSlot.updateMany).not.toHaveBeenCalled();
    expect(written()).toEqual([]);
    await expect(move("2026-12-12T10:00")).resolves.toMatchObject({ ok: true });
    // A class starting in an hour may still be put off by half an hour.
    db.classSlot.findUniqueOrThrow.mockResolvedValue({ startsAt: new Date("2026-12-11T05:00:00Z"), endsAt: new Date("2026-12-11T06:30:00Z") });
    await expect(move("2026-12-11T11:30")).resolves.toMatchObject({ ok: true });
  });

  it("with nobody booked, any future time is fine and nobody is told", async () => {
    db.booking.count.mockResolvedValue(0);
    await expect(updateClass("class1", { ...valid, startsAt: "2026-12-11T12:00" }, now)).resolves.toMatchObject({ ok: true });
    expect(db.booking.findMany).not.toHaveBeenCalled();
  });

  it("tells nobody if the class started before the change was saved; a failed email doesn't undo the change", async () => {
    db.classSlot.updateMany.mockResolvedValue({ count: 0 });
    await updateClass("class1", { ...valid, startsAt: "2026-12-13T19:00" }, now);
    expect(written()).toEqual([]);
    expect(sendEmail).not.toHaveBeenCalled();
    db.classSlot.updateMany.mockResolvedValue({ count: 1 });
    sendEmail.mockRejectedValueOnce(new Error("mail server down"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(updateClass("class1", { ...valid, startsAt: "2026-12-13T19:00" }, now)).resolves.toMatchObject({ ok: true });
    await vi.waitFor(() => expect(sendEmail).toHaveBeenCalledTimes(2)); // the next student still gets theirs
    log.mockRestore();
  });
});

describe("deleteClass", () => {
  it("deletes only the tutor's class, only before it starts, with the class row locked", async () => {
    await expect(deleteClass("class1", now)).resolves.toMatchObject({ ok: true, courseId: "course1" });
    expect(db.$queryRaw).toHaveBeenCalled();
    expect(db.classSlot.findFirst.mock.calls[1][0].where).toEqual({
      id: "class1",
      tutorId: "tutor1",
      startsAt: { gt: now },
    });
    expect(db.classSlot.delete).toHaveBeenCalledWith({ where: { id: "class1" } });
  });

  it("refuses a started class and another tutor's class", async () => {
    db.classSlot.findFirst.mockResolvedValueOnce({ courseId: "course1", startsAt: now });
    await expect(deleteClass("class1", now)).resolves.toMatchObject({ ok: false });
    db.classSlot.findFirst.mockResolvedValueOnce(null);
    await expect(deleteClass("class2", now)).resolves.toMatchObject({ ok: false, message: "Class not found." });
    expect(db.classSlot.delete).not.toHaveBeenCalled();
  });

  it("refuses if the class starts between the check and the delete", async () => {
    db.classSlot.findFirst
      .mockResolvedValueOnce({ courseId: "course1", startsAt: new Date("2026-12-13T12:00:00Z") })
      .mockResolvedValueOnce(null);
    await expect(deleteClass("class1", now)).resolves.toMatchObject({ ok: false });
    expect(db.classSlot.delete).not.toHaveBeenCalled();
  });

  it("refuses a class with taken seats", async () => {
    db.booking.count.mockResolvedValue(1);
    await expect(deleteClass("class1", now)).resolves.toMatchObject({
      ok: false,
      message: expect.stringContaining("Students have booked this class, so it can't be deleted."),
    });
    expect(db.classSlot.delete).not.toHaveBeenCalled();
  });

  it("never deletes a class with payment history", async () => {
    db.payment.count.mockResolvedValue(1);
    await expect(deleteClass("class1", now)).resolves.toMatchObject({
      ok: false,
      message: "This class has payment history, so it is kept for the record.",
    });
    expect(db.payment.count.mock.calls[0][0].where).toEqual({ booking: { classId: "class1" } });
    expect(db.booking.deleteMany).not.toHaveBeenCalled();
    expect(db.classSlot.delete).not.toHaveBeenCalled();
  });

  it("clears unpaid holds that ran out before deleting the class", async () => {
    await deleteClass("class1", now);
    expect(db.booking.deleteMany).toHaveBeenCalledWith({ where: { classId: "class1" } });
    expect(db.booking.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(
      db.classSlot.delete.mock.invocationCallOrder[0],
    );
  });
});

describe("listCourseClasses", () => {
  it("shows the tutor who booked: paid students' names only, and seats being paid for", async () => {
    db.classSlot.findMany.mockResolvedValue([
      {
        id: "class1",
        capacity: 5,
        bookings: [{ student: { name: "Rahim" } }, { student: { name: "Karim" } }],
        _count: { bookings: 1 },
      },
    ]);
    await expect(listCourseClasses("course1", now)).resolves.toEqual([
      { id: "class1", capacity: 5, students: ["Rahim", "Karim"], seatsHeld: 1 },
    ]);
    const query = db.classSlot.findMany.mock.calls[0][0];
    expect(query.where).toEqual({ courseId: "course1", tutor: { userId: "user1" } });
    expect(query.select.bookings.where).toEqual({ status: { in: ["CONFIRMED", "COMPLETED"] } });
    expect(query.select.bookings.select).toEqual({ student: { select: { name: true } } });
    expect(query.select._count.select.bookings.where).toEqual({ status: "HELD", holdExpiresAt: { gt: now } });
  });
});
