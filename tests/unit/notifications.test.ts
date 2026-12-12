import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  notification: { findFirst: vi.fn(), updateMany: vi.fn(), createMany: vi.fn(), count: vi.fn(), findMany: vi.fn() },
}));
const { getCurrentUser } = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/auth/session", () => ({ getCurrentUser }));

import { markAllRead, openNotification } from "@/server/notifications/notifications";
import { notifyUsers, short } from "@/server/notifications/notify";

const now = new Date("2026-12-12T10:00:00Z");

beforeEach(() => {
  vi.clearAllMocks();
  getCurrentUser.mockResolvedValue({ id: "user1" });
  db.notification.findFirst.mockResolvedValue({ link: "/courses/c1#notes" });
});

describe("notifyUsers", () => {
  it("one notification per person, even if named twice", async () => {
    await notifyUsers(db as never, ["a", "b", "a"], "New notes", "/courses/c1");
    expect(db.notification.createMany).toHaveBeenCalledWith({
      data: [
        { userId: "a", message: "New notes", link: "/courses/c1" },
        { userId: "b", message: "New notes", link: "/courses/c1" },
      ],
    });
  });

  it("nobody to tell: nothing is written", async () => {
    await notifyUsers(db as never, [], "New notes", "/courses/c1");
    expect(db.notification.createMany).not.toHaveBeenCalled();
  });

  it("a link to another site is a bug: it throws, so the whole transaction is undone", async () => {
    await expect(notifyUsers(db as never, ["a"], "x", "https://evil.example")).rejects.toThrow();
    await expect(notifyUsers(db as never, ["a"], "x", "//evil.example")).rejects.toThrow();
  });

  it("short() keeps messages to one line", () => {
    expect(short("Newton's laws")).toBe("Newton's laws");
    expect(short("a\n b", 60)).toBe("a b");
    expect(short("x".repeat(70), 10)).toBe(`${"x".repeat(9)}…`);
  });
});

describe("openNotification", () => {
  it("marks your own notification read and goes to its page", async () => {
    await expect(openNotification("n1", now)).resolves.toBe("/courses/c1#notes");
    expect(db.notification.findFirst).toHaveBeenCalledWith({ where: { id: "n1", userId: "user1" }, select: { link: true } });
    expect(db.notification.updateMany).toHaveBeenCalledWith({
      where: { id: "n1", userId: "user1", readAt: null },
      data: { readAt: now },
    });
  });

  it("someone else's notification: nothing changes, back to your list", async () => {
    db.notification.findFirst.mockResolvedValue(null);
    await expect(openNotification("n2", now)).resolves.toBe("/notifications");
    expect(db.notification.updateMany).not.toHaveBeenCalled();
  });

  it("signed out: sign in; mark all read touches only your own", async () => {
    getCurrentUser.mockResolvedValue(null);
    await expect(openNotification("n1", now)).resolves.toBe("/sign-in");
    getCurrentUser.mockResolvedValue({ id: "user1" });
    await markAllRead(now);
    expect(db.notification.updateMany).toHaveBeenCalledWith({ where: { userId: "user1", readAt: null }, data: { readAt: now } });
  });
});
