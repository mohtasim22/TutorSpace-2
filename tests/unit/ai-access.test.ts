import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ material: { findUnique: vi.fn() } }));
const access = vi.hoisted(() => ({ courseAccess: vi.fn(), NOT_IN_COURSE: "A course space is for its tutor and the students who have paid for a class in it." }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/courses/access", () => access);

import { materialAccess } from "@/server/ai/access";

const pdf = { id: "m1", courseId: "c1", kind: "PDF", title: "Chapter 3", fileUrl: "https://x/ch3.pdf" };
const as = (role: string, manage = false) => ({ ok: true, manage, user: { id: "u1", name: "A", role }, course: { id: "c1" } });

beforeEach(() => {
  vi.clearAllMocks();
  db.material.findUnique.mockResolvedValue(pdf);
});

describe("materialAccess (step 1 of every AI request)", () => {
  it("the course's tutor and a paid student may use the AI; an admin may only look", async () => {
    access.courseAccess.mockResolvedValue(as("TUTOR", true));
    await expect(materialAccess("m1")).resolves.toMatchObject({ ok: true, canUseAi: true, material: { id: "m1", title: "Chapter 3" } });
    access.courseAccess.mockResolvedValue(as("STUDENT"));
    await expect(materialAccess("m1")).resolves.toMatchObject({ ok: true, canUseAi: true });
    access.courseAccess.mockResolvedValue(as("ADMIN"));
    await expect(materialAccess("m1")).resolves.toMatchObject({ ok: true, canUseAi: false });
    expect(access.courseAccess).toHaveBeenCalledWith("c1");
  });

  it("someone outside the course gets the course's refusal", async () => {
    access.courseAccess.mockResolvedValue({ ok: false, message: access.NOT_IN_COURSE });
    await expect(materialAccess("m1")).resolves.toEqual({ ok: false, message: access.NOT_IN_COURSE });
  });

  it("a missing material, or a whiteboard picture, answers like someone else's course (nothing leaks)", async () => {
    access.courseAccess.mockResolvedValue({ ok: false, message: access.NOT_IN_COURSE });
    db.material.findUnique.mockResolvedValue(null);
    await expect(materialAccess("nope")).resolves.toEqual({ ok: false, message: access.NOT_IN_COURSE });

    access.courseAccess.mockResolvedValue(as("TUTOR", true));
    db.material.findUnique.mockResolvedValue({ ...pdf, kind: "BOARD" });
    await expect(materialAccess("m1")).resolves.toEqual({ ok: false, message: access.NOT_IN_COURSE });
  });

  it("someone signed out is sent to sign in", async () => {
    access.courseAccess.mockResolvedValue({ ok: false, message: "Please sign in to open this course.", signIn: true });
    await expect(materialAccess("m1")).resolves.toMatchObject({ ok: false, signIn: true });
  });
});
