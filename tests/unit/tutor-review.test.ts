import { beforeEach, describe, expect, it, vi } from "vitest";

// Stand-ins: the admin check, the database, the mail sender, and Next.js's after()
// (which normally runs a task once the reply is sent; here we run the tasks by hand).
const { requireRole, updateMany, findUnique, sendEmail, tasks } = vi.hoisted(() => ({
  requireRole: vi.fn(),
  updateMany: vi.fn(),
  findUnique: vi.fn(),
  sendEmail: vi.fn(),
  tasks: [] as (() => Promise<void>)[],
}));
vi.mock("@/server/auth/session", () => ({ requireRole }));
vi.mock("@/lib/db", () => ({ db: { tutorProfile: { updateMany, findUnique } } }));
vi.mock("@/lib/email", async (importOriginal) => ({ ...(await importOriginal<object>()), sendEmail }));
vi.mock("next/server", () => ({ after: (task: () => Promise<void>) => tasks.push(task) }));

import { tutorRejectedEmail } from "@/lib/email";
import { reviewTutor } from "@/server/admin/tutors";
import { reviewableStatuses, tutorReviewSchema } from "@/server/tutors/rules";

const seenAt = "2026-12-04T14:30:00.000Z";
const approve = { profileId: "p1", seenAt, decision: "APPROVE" };
const reject = { profileId: "p1", seenAt, decision: "REJECT", note: "Please add your university and degree." };

async function runAfterTasks() {
  for (const task of tasks.splice(0)) await task();
}

beforeEach(() => {
  vi.clearAllMocks();
  tasks.length = 0;
  requireRole.mockResolvedValue({ id: "admin1", role: "ADMIN" });
  updateMany.mockResolvedValue({ count: 1 });
  findUnique.mockResolvedValue({ user: { name: "Nusrat Akter", email: "tutor@example.com" } });
  vi.stubEnv("BETTER_AUTH_URL", "https://tutorspace.example");
});

describe("tutorReviewSchema", () => {
  it("needs a reason of at least 10 characters to reject", () => {
    expect(tutorReviewSchema.safeParse({ ...reject, note: "  no  " }).success).toBe(false);
    expect(tutorReviewSchema.safeParse(reject).success).toBe(true);
  });

  it("approves without a reason, and refuses an unknown decision", () => {
    expect(tutorReviewSchema.safeParse(approve).success).toBe(true);
    expect(tutorReviewSchema.safeParse({ ...approve, decision: "DELETE" }).success).toBe(false);
  });
});

describe("reviewableStatuses", () => {
  it("approves only a waiting profile; rejects a waiting or an approved one; never a rejected one", () => {
    expect(reviewableStatuses("APPROVE")).toEqual(["PENDING"]);
    expect(reviewableStatuses("REJECT")).toEqual(["PENDING", "APPROVED"]);
  });
});

describe("reviewTutor", () => {
  it("checks for an admin before anything else", async () => {
    requireRole.mockRejectedValue(new Error("REDIRECT /student"));
    await expect(reviewTutor(approve)).rejects.toThrow("REDIRECT /student");
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("approves only a waiting profile the tutor hasn't changed since the admin opened it, then emails", async () => {
    await expect(reviewTutor(approve)).resolves.toEqual({ ok: true, status: "APPROVED" });
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: "p1", status: { in: ["PENDING"] }, updatedAt: new Date(seenAt) },
      data: expect.objectContaining({ status: "APPROVED", reviewNote: null }),
    });
    await runAfterTasks();
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "tutor@example.com", subject: "Your TutorSpace tutor profile is approved" }),
    );
  });

  it("saves the reason with a rejection and emails it", async () => {
    await expect(reviewTutor(reject)).resolves.toEqual({ ok: true, status: "REJECTED" });
    expect(updateMany.mock.calls[0][0].data.reviewNote).toBe(reject.note);
    await runAfterTasks();
    expect(sendEmail.mock.calls[0][0].text).toContain(reject.note);
  });

  it("refuses, and emails nobody, when the profile changed or was already reviewed", async () => {
    updateMany.mockResolvedValue({ count: 0 });
    const result = await reviewTutor(approve);
    expect(result.ok).toBe(false);
    await runAfterTasks();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("refuses a rejection with no reason without touching the database", async () => {
    const result = await reviewTutor({ ...reject, note: "" });
    expect(result).toMatchObject({ ok: false, fieldErrors: { note: [expect.any(String)] } });
    expect(updateMany).not.toHaveBeenCalled();
  });
});

describe("tutorRejectedEmail", () => {
  it("escapes the reason, so an admin's text can't add HTML to the email", () => {
    const email = tutorRejectedEmail("Nusrat", "<b>Fix</b> your bio", "https://tutorspace.example/tutor/profile");
    expect(email.html).toContain("&lt;b&gt;Fix&lt;/b&gt;");
    expect(email.html).not.toContain("<b>Fix</b>");
  });
});