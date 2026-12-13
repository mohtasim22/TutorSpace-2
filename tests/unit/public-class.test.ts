import { beforeEach, describe, expect, it, vi } from "vitest";

// Stand-in for the database.
const db = vi.hoisted(() => ({ classSlot: { findFirst: vi.fn() }, booking: { count: vi.fn() } }));
vi.mock("@/lib/db", () => ({ db }));

import { getPublicClass } from "@/server/classes/public";

const now = new Date("2026-12-11T04:00:00Z");

beforeEach(() => {
  vi.clearAllMocks();
  db.classSlot.findFirst.mockResolvedValue({ id: "class1", capacity: 5 });
  db.booking.count.mockResolvedValue(2);
});

describe("getPublicClass", () => {
  it("shows only an upcoming class of an approved tutor, in an active course, with public fields", async () => {
    await getPublicClass("class1", now);
    const query = db.classSlot.findFirst.mock.calls[0][0];
    expect(query.where).toEqual({
      id: "class1",
      startsAt: { gt: now },
      course: { status: "ACTIVE" },
      tutor: { status: "APPROVED", user: { status: "ACTIVE" } },
    });
    expect(query.select.tutor).toEqual({ select: { id: true, displayName: true } });
  });

  it("works out the seats left", async () => {
    await expect(getPublicClass("class1", now)).resolves.toMatchObject({ seatsLeft: 3 });
    db.booking.count.mockResolvedValue(5);
    await expect(getPublicClass("class1", now)).resolves.toMatchObject({ seatsLeft: 0 });
  });

  it("gives nothing for a class the public can't see", async () => {
    db.classSlot.findFirst.mockResolvedValue(null);
    await expect(getPublicClass("class1", now)).resolves.toBeNull();
    expect(db.booking.count).not.toHaveBeenCalled();
  });
});
