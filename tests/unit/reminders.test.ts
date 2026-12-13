import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const db = {
    classSlot: { findMany: vi.fn(), updateMany: vi.fn(), findUniqueOrThrow: vi.fn() },
    homework: { findMany: vi.fn(), updateMany: vi.fn(), findUniqueOrThrow: vi.fn() },
    booking: { updateMany: vi.fn(), findMany: vi.fn() },
    notification: { createMany: vi.fn() },
    $transaction: vi.fn(),
  };
  db.$transaction.mockImplementation((work: (tx: typeof db) => unknown) => work(db));
  return db;
});
const mail = vi.hoisted(() => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/lib/email", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/email")>()), ...mail }));

import { completeFinishedBookings, EMAILS_PER_RUN, expireOldHolds, runReminders, sendReminderEmails } from "@/server/reminders/reminders";

// Sun 13 Dec 2026, 5:40 pm in Dhaka.
const now = new Date("2026-12-13T11:40:00Z");
const startsAt = new Date("2026-12-13T12:00:00Z"); // 6:00 pm
const student = (n: number) => ({ id: `s${n}`, name: `Student ${n}`, email: `s${n}@example.com` });
const classRow = (students: number, tutorStatus = "ACTIVE") => ({
  title: "Newton's laws",
  startsAt,
  tutor: { user: { id: "t1", name: "Tutor", email: "t@example.com", status: tutorStatus } },
  bookings: Array.from({ length: students }, (_, i) => ({ student: student(i + 1) })),
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("BETTER_AUTH_URL", "https://tutorspace.example");
  db.booking.updateMany.mockResolvedValue({ count: 0 });
  db.classSlot.findMany.mockResolvedValue([{ id: "c1" }]);
  db.classSlot.updateMany.mockResolvedValue({ count: 1 });
  db.classSlot.findUniqueOrThrow.mockResolvedValue(classRow(2));
  db.homework.findMany.mockResolvedValue([]);
  db.homework.updateMany.mockResolvedValue({ count: 1 });
  db.booking.findMany.mockResolvedValue([]);
});
afterEach(() => vi.unstubAllEnvs());

describe("class reminders: starts in 30 minutes", () => {
  it("claims the class first (only while unclaimed and still within 30 minutes), then tells the paid students and the tutor", async () => {
    const { report, emails } = await runReminders(now);
    const window = { gt: now, lte: new Date("2026-12-13T12:10:00Z") };
    expect(db.classSlot.findMany.mock.calls[0][0].where).toEqual({ reminderSentAt: null, startsAt: window });
    expect(db.classSlot.updateMany).toHaveBeenCalledWith({ where: { id: "c1", reminderSentAt: null, startsAt: window }, data: { reminderSentAt: now } });
    expect(db.classSlot.findUniqueOrThrow.mock.calls[0][0].select.bookings.where).toEqual({
      status: "CONFIRMED",
      student: { status: "ACTIVE" },
    });
    expect(db.notification.createMany).toHaveBeenCalledWith({
      data: ["s1", "s2", "t1"].map((userId) => ({ userId, message: "Newton's laws starts at 6:00 pm. Join from here.", link: "/live/c1" })),
    });
    expect(emails.map((e) => e.to)).toEqual(["s1@example.com", "s2@example.com", "t@example.com"]);
    expect(emails[0].subject).toBe("Starts at 6:00 pm: Newton's laws");
    expect(emails[0].text).toContain("https://tutorspace.example/live/c1");
    expect(report).toMatchObject({ classes: 1, notified: 3, emails: 3 });
  });

  it("the claim comes before anyone is told", async () => {
    await runReminders(now);
    expect(db.classSlot.updateMany.mock.invocationCallOrder[0]).toBeLessThan(db.notification.createMany.mock.invocationCallOrder[0]);
  });

  it("another run already claimed it: nobody is told twice", async () => {
    db.classSlot.updateMany.mockResolvedValue({ count: 0 });
    const { report, emails } = await runReminders(now);
    expect(db.notification.createMany).not.toHaveBeenCalled();
    expect(emails).toEqual([]);
    expect(report.classes).toBe(0);
  });

  it("nobody paid: no reminder, not even to the tutor; a suspended tutor isn't emailed", async () => {
    db.classSlot.findUniqueOrThrow.mockResolvedValue(classRow(0));
    expect((await runReminders(now)).emails).toEqual([]);
    expect(db.notification.createMany).not.toHaveBeenCalled();
    db.classSlot.findUniqueOrThrow.mockResolvedValue(classRow(1, "SUSPENDED"));
    expect((await runReminders(now)).emails.map((e) => e.to)).toEqual(["s1@example.com"]);
  });

  it(`stops claiming once ${EMAILS_PER_RUN} emails are waiting: the rest stay unclaimed for the next run`, async () => {
    db.classSlot.findMany.mockResolvedValue([{ id: "c1" }, { id: "c2" }]);
    db.classSlot.findUniqueOrThrow.mockResolvedValue(classRow(EMAILS_PER_RUN));
    await runReminders(now);
    expect(db.classSlot.updateMany).toHaveBeenCalledTimes(1);
  });
});

describe("homework reminders: due in 24 hours", () => {
  beforeEach(() => {
    db.classSlot.findMany.mockResolvedValue([]);
    db.homework.findMany.mockResolvedValue([{ id: "h1" }]);
    db.homework.findUniqueOrThrow.mockResolvedValue({
      title: "Problem set 1",
      dueAt: new Date("2026-12-14T12:00:00Z"),
      courseId: "course1",
      course: { title: "Physics", status: "ACTIVE" },
    });
    db.booking.findMany.mockResolvedValue([{ student: student(1) }]);
  });

  it("tells only the course's paid, active students who haven't handed in, once each", async () => {
    const { emails } = await runReminders(now);
    expect(db.homework.updateMany).toHaveBeenCalledWith({
      where: { id: "h1", reminderSentAt: null, dueAt: { gt: now, lte: new Date("2026-12-14T11:40:00Z") } },
      data: { reminderSentAt: now },
    });
    expect(db.booking.findMany.mock.calls[0][0]).toMatchObject({
      where: {
        status: { in: ["CONFIRMED", "COMPLETED"] },
        class: { courseId: "course1" },
        student: { status: "ACTIVE", submissions: { none: { homeworkId: "h1" } } },
      },
      distinct: ["studentId"],
    });
    expect(db.notification.createMany).toHaveBeenCalledWith({
      data: [
        {
          userId: "s1",
          message: "Problem set 1 is due Mon 14 Dec, 6:00 pm. You haven't handed it in yet.",
          link: "/courses/course1/homework/h1",
        },
      ],
    });
    expect(emails).toHaveLength(1);
    expect(emails[0].subject).toBe("Due Mon 14 Dec, 6:00 pm: Problem set 1");
  });

  it("an archived course's homework: claimed, nobody told", async () => {
    db.homework.findUniqueOrThrow.mockResolvedValue({
      title: "x",
      dueAt: new Date("2026-12-14T12:00:00Z"),
      courseId: "course1",
      course: { title: "Physics", status: "ARCHIVED" },
    });
    expect((await runReminders(now)).emails).toEqual([]);
    expect(db.booking.findMany).not.toHaveBeenCalled();
  });
});

describe("expireOldHolds", () => {
  it("marks only HELD bookings whose 15 minutes are over as EXPIRED", async () => {
    db.booking.updateMany.mockResolvedValue({ count: 2 });
    await expect(expireOldHolds(now)).resolves.toBe(2);
    expect(db.booking.updateMany).toHaveBeenCalledWith({
      where: { status: "HELD", holdExpiresAt: { lt: now } },
      data: { status: "EXPIRED" },
    });
  });

  it("runs as part of every cron run", async () => {
    db.booking.updateMany.mockResolvedValue({ count: 1 });
    const { report } = await runReminders(now);
    expect(report).toMatchObject({ completed: 1, expired: 1 });
  });
});

describe("completeFinishedBookings", () => {
  it("only paid bookings, only once the live class has closed (15 minutes after the end)", async () => {
    db.booking.updateMany.mockResolvedValue({ count: 3 });
    await expect(completeFinishedBookings(now)).resolves.toBe(3);
    expect(db.booking.updateMany).toHaveBeenCalledWith({
      where: { status: "CONFIRMED", class: { endsAt: { lt: new Date("2026-12-13T11:25:00Z") } } },
      data: { status: "COMPLETED" },
    });
  });
});

describe("sendReminderEmails", () => {
  it("sends each once; a failure is logged and counted, never retried", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mail.sendEmail.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("SMTP down")).mockResolvedValue(undefined);
    const emails = Array.from({ length: 7 }, (_, i) => ({ to: `s${i}@example.com`, subject: "s", text: "t", html: "h" }));
    await expect(sendReminderEmails(emails)).resolves.toEqual({ sent: 6, failed: 1 });
    expect(mail.sendEmail).toHaveBeenCalledTimes(7);
  });
});
