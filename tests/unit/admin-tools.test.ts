import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Stand-ins for the admin check and the database. `calls` records the order of the steps
// inside a transaction (lock, change, recount).
const { requireRole, db, tx, calls, refreshTutorRating } = vi.hoisted(() => {
  const calls: string[] = [];
  const tx = {
    user: { update: vi.fn(async () => calls.push("user.update")) },
    session: { deleteMany: vi.fn(async () => calls.push("session.deleteMany")) },
    review: { update: vi.fn(async () => calls.push("review.update")) },
    $queryRaw: vi.fn(async (sql: TemplateStringsArray) => calls.push(sql.join("?").includes("FOR UPDATE") ? "lock" : "query")),
  };
  return {
    calls,
    tx,
    requireRole: vi.fn(),
    refreshTutorRating: vi.fn(async () => calls.push("refresh")),
    db: {
      user: { findMany: vi.fn(), findUnique: vi.fn() },
      classSlot: { findMany: vi.fn() },
      booking: { count: vi.fn() },
      course: { updateMany: vi.fn() },
      review: { findUnique: vi.fn() },
      $transaction: vi.fn(async (work: (client: typeof tx) => Promise<unknown>) => work(tx)),
    },
  };
});
vi.mock("@/server/auth/session", () => ({ requireRole }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/reviews/reviews", () => ({ refreshTutorRating }));

import { setCourseStatusByAdmin } from "@/server/admin/courses";
import { setReviewStatus } from "@/server/admin/reviews";
import { listServices } from "@/server/admin/services";
import { getUserForAdmin, listUsers, readUserFilters, setUserStatus } from "@/server/admin/users";

const now = new Date("2026-12-13T10:00:00Z");

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  requireRole.mockResolvedValue({ id: "admin1", role: "ADMIN" });
});
afterEach(() => vi.unstubAllEnvs());

describe("every admin tool checks for an admin first", () => {
  it("refuses anyone else before touching the database", async () => {
    requireRole.mockRejectedValue(new Error("REDIRECT /student"));
    await expect(listUsers({ q: "", role: null })).rejects.toThrow("REDIRECT");
    await expect(getUserForAdmin("u1", now)).rejects.toThrow("REDIRECT");
    await expect(setUserStatus("u1", "SUSPENDED")).rejects.toThrow("REDIRECT");
    await expect(setCourseStatusByAdmin("c1", "ARCHIVED")).rejects.toThrow("REDIRECT");
    await expect(setReviewStatus("r1", "HIDDEN")).rejects.toThrow("REDIRECT");
    await expect(listServices()).rejects.toThrow("REDIRECT");
    expect(requireRole).toHaveBeenCalledWith("ADMIN");
    expect(db.user.findMany).not.toHaveBeenCalled();
    expect(db.user.findUnique).not.toHaveBeenCalled();
    expect(db.course.updateMany).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});

describe("readUserFilters", () => {
  it("trims the search, keeps it short, and ignores an unknown role", () => {
    expect(readUserFilters({ q: "  rahim ", role: "TUTOR" })).toEqual({ q: "rahim", role: "TUTOR" });
    expect(readUserFilters({ q: "x".repeat(300), role: "OWNER" })).toEqual({ q: "x".repeat(100), role: null });
    expect(readUserFilters({})).toEqual({ q: "", role: null });
  });
});

describe("listUsers", () => {
  it("searches name or email, filters by role, and returns only chosen fields", async () => {
    db.user.findMany.mockResolvedValue([]);
    await listUsers({ q: "rahim", role: "STUDENT" });
    const query = db.user.findMany.mock.calls[0][0];
    expect(query.where).toEqual({
      role: "STUDENT",
      OR: [{ name: { contains: "rahim", mode: "insensitive" } }, { email: { contains: "rahim", mode: "insensitive" } }],
    });
    expect(Object.keys(query.select).sort()).toEqual(["createdAt", "email", "id", "name", "role", "status"]);
    expect(query.take).toBe(50);
  });
});

describe("getUserForAdmin", () => {
  it("lists a tutor's paid classes still to come, and marks the admin's own account", async () => {
    db.user.findUnique.mockResolvedValue({ id: "admin1", role: "TUTOR", tutorProfile: { id: "tp1" } });
    db.classSlot.findMany.mockResolvedValue([{ id: "k1", title: "Waves", startsAt: now, _count: { bookings: 2 } }]);
    const result = await getUserForAdmin("admin1", now);
    expect(db.classSlot.findMany.mock.calls[0][0].where).toMatchObject({ tutorId: "tp1", startsAt: { gt: now } });
    expect(result).toMatchObject({ self: true, upcoming: [{ id: "k1", students: 2 }], upcomingBookings: 0 });
  });

  it("counts a student's paid classes still to come", async () => {
    db.user.findUnique.mockResolvedValue({ id: "s1", role: "STUDENT", tutorProfile: null });
    db.booking.count.mockResolvedValue(3);
    const result = await getUserForAdmin("s1", now);
    expect(db.booking.count).toHaveBeenCalledWith({ where: { studentId: "s1", status: "CONFIRMED", class: { startsAt: { gt: now } } } });
    expect(result).toMatchObject({ self: false, upcoming: [], upcomingBookings: 3 });
  });

  it("is null for an account that doesn't exist", async () => {
    db.user.findUnique.mockResolvedValue(null);
    expect(await getUserForAdmin("nobody", now)).toBeNull();
  });
});

describe("setUserStatus", () => {
  it("suspends and signs the person out everywhere, in one transaction", async () => {
    db.user.findUnique.mockResolvedValue({ role: "TUTOR" });
    expect(await setUserStatus("t1", "SUSPENDED")).toEqual({ ok: true, status: "SUSPENDED" });
    expect(tx.user.update).toHaveBeenCalledWith({ where: { id: "t1" }, data: { status: "SUSPENDED" }, select: { id: true } });
    expect(tx.session.deleteMany).toHaveBeenCalledWith({ where: { userId: "t1" } });
    expect(calls).toEqual(["user.update", "session.deleteMany"]);
  });

  it("reactivates without touching sessions", async () => {
    db.user.findUnique.mockResolvedValue({ role: "STUDENT" });
    expect(await setUserStatus("s1", "ACTIVE")).toEqual({ ok: true, status: "ACTIVE" });
    expect(tx.session.deleteMany).not.toHaveBeenCalled();
  });

  it("refuses your own account, another admin, a missing account and an unknown status", async () => {
    expect(await setUserStatus("admin1", "SUSPENDED")).toEqual({ ok: false, message: "You can't suspend your own account." });
    db.user.findUnique.mockResolvedValue({ role: "ADMIN" });
    expect(await setUserStatus("admin2", "SUSPENDED")).toEqual({ ok: false, message: "Admin accounts can't be suspended here." });
    db.user.findUnique.mockResolvedValue(null);
    expect(await setUserStatus("nobody", "SUSPENDED")).toEqual({ ok: false, message: "That account wasn't found." });
    expect(await setUserStatus("s1", "DELETED")).toMatchObject({ ok: false });
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});

describe("setCourseStatusByAdmin", () => {
  it("archives or restores a course, and says when it isn't there", async () => {
    db.course.updateMany.mockResolvedValue({ count: 1 });
    expect(await setCourseStatusByAdmin("c1", "ARCHIVED")).toEqual({ ok: true, courseId: "c1" });
    expect(db.course.updateMany).toHaveBeenCalledWith({ where: { id: "c1" }, data: { status: "ARCHIVED" } });
    db.course.updateMany.mockResolvedValue({ count: 0 });
    expect(await setCourseStatusByAdmin("c2", "ACTIVE")).toEqual({ ok: false, message: "That course wasn't found." });
  });

  it("refuses an unknown status without writing", async () => {
    expect(await setCourseStatusByAdmin("c1", "DELETED")).toMatchObject({ ok: false });
    expect(db.course.updateMany).not.toHaveBeenCalled();
  });
});

describe("setReviewStatus", () => {
  it("locks the tutor's row, changes the review, then recounts the rating, in one transaction", async () => {
    db.review.findUnique.mockResolvedValue({ tutorId: "tp1" });
    expect(await setReviewStatus("r1", "HIDDEN")).toEqual({ ok: true });
    expect(calls).toEqual(["lock", "review.update", "refresh"]);
    expect(tx.review.update).toHaveBeenCalledWith({ where: { id: "r1" }, data: { status: "HIDDEN" }, select: { id: true } });
    expect(refreshTutorRating).toHaveBeenCalledWith(tx, "tp1");
  });

  it("refuses an unknown status or a missing review", async () => {
    expect(await setReviewStatus("r1", "DELETED")).toMatchObject({ ok: false });
    db.review.findUnique.mockResolvedValue(null);
    expect(await setReviewStatus("r9", "VISIBLE")).toEqual({ ok: false, message: "That review wasn't found." });
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});

describe("listServices", () => {
  it("says only yes or no, never a value", async () => {
    for (const name of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "EMAIL_FROM"]) vi.stubEnv(name, `secret-${name}`);
    vi.stubEnv("AI_PROVIDER", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("CRON_SECRET", "short-secret");
    const services = await listServices();
    const byName = Object.fromEntries(services.map((s) => [s.name, s.ready]));
    expect(byName).toMatchObject({ Email: true, "Claude (AI)": false, Cron: false });
    expect(JSON.stringify(services)).not.toContain("secret-");
    expect(JSON.stringify(services)).not.toContain("short-secret");
  });

  it("with Gemini chosen, the AI row names Gemini and waits for Google's key", async () => {
    vi.stubEnv("AI_PROVIDER", "gemini");
    vi.stubEnv("ANTHROPIC_API_KEY", "anthropic-key");
    vi.stubEnv("GEMINI_API_KEY", "");
    const ai = (await listServices()).find((s) => s.name === "Gemini (AI)");
    expect(ai).toMatchObject({ ready: false, missing: "GEMINI_API_KEY" });
  });

  it("needs a cron secret of 32 characters or more", async () => {
    vi.stubEnv("CRON_SECRET", "x".repeat(32));
    expect((await listServices()).find((s) => s.name === "Cron")?.ready).toBe(true);
  });
});
