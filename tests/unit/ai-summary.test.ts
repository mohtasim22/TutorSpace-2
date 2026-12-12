import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  material: { updateMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  aiUsage: { create: vi.fn() },
}));
const ai = vi.hoisted(() => ({ materialAccess: vi.fn() }));
const client = vi.hoisted(() => ({ aiConfigured: vi.fn(), askClaude: vi.fn() }));
const pdf = vi.hoisted(() => ({ pdfForClaude: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/ai/access", () => ({
  ...ai,
  NOT_CONFIGURED: "The AI study tools aren't set up on this server yet.",
  NOT_FOR_ADMIN: "The AI study tools are for the course's tutor and its students.",
}));
vi.mock("@/server/ai/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/ai/client")>()),
  ...client,
}));
vi.mock("@/server/ai/pdf", () => pdf);

import { AiError } from "@/server/ai/client";
import { claimSummary, makeSummary, toStoredSummary } from "@/server/ai/summary";

const now = new Date("2026-12-13T10:00:00Z");
const allowed = (role: string, manage = false) => ({
  ok: true,
  canUseAi: manage || role === "STUDENT",
  access: { manage, user: { id: "u1", role }, course: { title: "Physics" } },
  material: { id: "m1", courseId: "c1", title: "Chapter 3", fileUrl: "https://x/ch3.pdf" },
});
const answer = {
  overview: " Forces and motion. ",
  key_points: ["First law", " ", "Second law"],
  key_terms: [{ term: "Inertia", meaning: "Resisting change" }, { term: "", meaning: "dropped" }],
};
const stored = {
  overview: "Forces and motion.",
  keyPoints: ["First law", "Second law"],
  keyTerms: [{ term: "Inertia", meaning: "Resisting change" }],
};

beforeEach(() => {
  vi.clearAllMocks();
  ai.materialAccess.mockResolvedValue(allowed("STUDENT"));
  client.aiConfigured.mockReturnValue(true);
  client.askClaude.mockResolvedValue(answer);
  pdf.pdfForClaude.mockResolvedValue({ type: "document" });
  db.material.updateMany.mockResolvedValue({ count: 1 });
});

describe("toStoredSummary", () => {
  it("trims, drops empty items and keeps at most 8 points and 10 terms", () => {
    expect(toStoredSummary(answer)).toEqual(stored);
    const long = toStoredSummary({
      overview: "x",
      key_points: Array.from({ length: 12 }, (_, i) => `p${i}`),
      key_terms: Array.from({ length: 14 }, (_, i) => ({ term: `t${i}`, meaning: "m" })),
    });
    expect(long?.keyPoints).toHaveLength(8);
    expect(long?.keyTerms).toHaveLength(10);
  });
  it("an empty overview or no key points is not a summary", () => {
    expect(toStoredSummary({ overview: " ", key_points: ["a"], key_terms: [] })).toBeNull();
    expect(toStoredSummary({ overview: "a", key_points: [], key_terms: [] })).toBeNull();
  });
});

describe("claimSummary", () => {
  it("first time: only where there is no summary and nobody started in the last 3 minutes", async () => {
    await expect(claimSummary("m1", false, now)).resolves.toBe(true);
    expect(db.material.updateMany).toHaveBeenCalledWith({
      where: {
        id: "m1",
        kind: "PDF",
        summaryAt: null,
        OR: [{ summaryStartedAt: null }, { summaryStartedAt: { lt: new Date("2026-12-13T09:57:00Z") } }],
      },
      data: { summaryStartedAt: now },
    });
  });
  it("the tutor's new version: 5 minutes after the last start, summary or not", async () => {
    db.material.updateMany.mockResolvedValue({ count: 0 });
    await expect(claimSummary("m1", true, now)).resolves.toBe(false);
    expect(db.material.updateMany).toHaveBeenCalledWith({
      where: {
        id: "m1",
        kind: "PDF",
        OR: [{ summaryStartedAt: null }, { summaryStartedAt: { lt: new Date("2026-12-13T09:55:00Z") } }],
      },
      data: { summaryStartedAt: now },
    });
  });
});

describe("makeSummary", () => {
  it("makes it once: claim, count the use, read the PDF, ask Claude, save it", async () => {
    await expect(makeSummary("m1", {}, now)).resolves.toEqual({ ok: true, summary: stored });
    expect(db.aiUsage.create).toHaveBeenCalledWith({ data: { userId: "u1", kind: "SUMMARY", createdAt: now }, select: { id: true } });
    expect(pdf.pdfForClaude).toHaveBeenCalledWith("https://x/ch3.pdf", "Chapter 3");
    expect(client.askClaude).toHaveBeenCalledWith(expect.objectContaining({ maxTokens: 8000, document: { type: "document" } }));
    expect(db.material.update).toHaveBeenCalledWith({
      where: { id: "m1" },
      data: { summary: stored, summaryAt: expect.any(Date) },
      select: { id: true },
    });
  });

  it("checks in order: access, then AI set up, then the claim; a refusal stops everything after it", async () => {
    ai.materialAccess.mockResolvedValue({ ok: false, message: "A course space is for …" });
    client.aiConfigured.mockReturnValue(false);
    await expect(makeSummary("m1", {}, now)).resolves.toEqual({ ok: false, message: "A course space is for …" });
    expect(client.aiConfigured).not.toHaveBeenCalled();

    ai.materialAccess.mockResolvedValue(allowed("STUDENT"));
    await expect(makeSummary("m1", {}, now)).resolves.toEqual({
      ok: false,
      message: "The AI study tools aren't set up on this server yet.",
    });
    expect(db.material.updateMany).not.toHaveBeenCalled();
    expect(client.askClaude).not.toHaveBeenCalled();
  });

  it("an admin may look but not ask Claude; only the tutor makes it again", async () => {
    ai.materialAccess.mockResolvedValue(allowed("ADMIN"));
    await expect(makeSummary("m1", {}, now)).resolves.toMatchObject({ ok: false, message: expect.stringContaining("tutor and its students") });
    ai.materialAccess.mockResolvedValue(allowed("STUDENT"));
    await expect(makeSummary("m1", { regenerate: true }, now)).resolves.toEqual({
      ok: false,
      message: "Only the course's tutor can make the summary again.",
    });
    expect(db.material.updateMany).not.toHaveBeenCalled();
  });

  it("someone else is already making it: no second call to Claude", async () => {
    db.material.updateMany.mockResolvedValue({ count: 0 });
    db.material.findUnique.mockResolvedValue({ summary: null, summaryAt: null });
    await expect(makeSummary("m1", {}, now)).resolves.toMatchObject({ ok: false, busy: true });
    expect(client.askClaude).not.toHaveBeenCalled();
  });

  it("it was made meanwhile: that summary is returned", async () => {
    db.material.updateMany.mockResolvedValue({ count: 0 });
    db.material.findUnique.mockResolvedValue({ summary: stored, summaryAt: now });
    await expect(makeSummary("m1", {}, now)).resolves.toEqual({ ok: true, summary: stored });
    expect(client.askClaude).not.toHaveBeenCalled();
  });

  it("the tutor asks again within 5 minutes: told to wait", async () => {
    ai.materialAccess.mockResolvedValue(allowed("TUTOR", true));
    db.material.updateMany.mockResolvedValue({ count: 0 });
    db.material.findUnique.mockResolvedValue({ summary: stored, summaryAt: now });
    await expect(makeSummary("m1", { regenerate: true }, now)).resolves.toMatchObject({
      ok: false,
      message: expect.stringContaining("5 minutes"),
    });
    expect(client.askClaude).not.toHaveBeenCalled();
  });

  it("when Claude fails, the message is shown and the next person may try straight away", async () => {
    client.askClaude.mockRejectedValue(new AiError("The AI is busy right now. Try again in a minute."));
    await expect(makeSummary("m1", {}, now)).resolves.toEqual({ ok: false, message: "The AI is busy right now. Try again in a minute." });
    expect(db.material.updateMany).toHaveBeenLastCalledWith({
      where: { id: "m1", summaryStartedAt: now, summaryAt: null },
      data: { summaryStartedAt: null },
    });
    expect(db.material.update).not.toHaveBeenCalled();
  });

  it("an unusable answer is not saved", async () => {
    client.askClaude.mockResolvedValue({ overview: "", key_points: [], key_terms: [] });
    await expect(makeSummary("m1", {}, now)).resolves.toEqual({ ok: false, message: "Claude's summary didn't come out right. Try again." });
    expect(db.material.update).not.toHaveBeenCalled();
  });
});
