import { beforeEach, describe, expect, it, vi } from "vitest";

// Stand-ins for the parts that need a real request: the session lookup,
// the request headers, and Next.js's redirect (which stops the page by throwing).
const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));

import { requireRole } from "@/server/auth/session";

function signedInAs(role: string, status = "ACTIVE") {
  getSession.mockResolvedValue({ user: { id: "u1", name: "Test Person", role, status } });
}

describe("requireRole", () => {
  beforeEach(() => getSession.mockReset());

  it("sends a visitor who is not signed in to the sign-in page", async () => {
    getSession.mockResolvedValue(null);
    await expect(requireRole("STUDENT")).rejects.toThrow("REDIRECT /sign-in");
  });

  it("lets the right role in and returns the user", async () => {
    signedInAs("TUTOR");
    await expect(requireRole("TUTOR")).resolves.toMatchObject({ id: "u1", role: "TUTOR" });
  });

  it("sends a signed-in person with the wrong role to their own home", async () => {
    signedInAs("STUDENT");
    await expect(requireRole("ADMIN")).rejects.toThrow("REDIRECT /student");
    signedInAs("TUTOR");
    await expect(requireRole("STUDENT")).rejects.toThrow("REDIRECT /tutor");
  });

  it("sends a suspended account to the paused page, even with the right role", async () => {
    signedInAs("ADMIN", "SUSPENDED");
    await expect(requireRole("ADMIN")).rejects.toThrow("REDIRECT /suspended");
  });
});