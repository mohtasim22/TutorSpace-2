import { beforeEach, describe, expect, it, vi } from "vitest";

// Stand-ins for the save rule and for Next.js's cache refresh and redirect
// (redirect stops the action by throwing, so the stand-in throws too).
const { saveMyTutorProfile } = vi.hoisted(() => ({ saveMyTutorProfile: vi.fn() }));
vi.mock("@/server/tutors/profile", () => ({ saveMyTutorProfile }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));

import { saveProfileAction } from "@/app/(tutor)/tutor/profile/actions";

describe("saveProfileAction", () => {
  beforeEach(() => saveMyTutorProfile.mockReset());

  it("goes to the profile page after a save", async () => {
    saveMyTutorProfile.mockResolvedValue({ ok: true });
    await expect(saveProfileAction(null, new FormData())).rejects.toThrow("REDIRECT /tutor/profile?saved=1");
  });

  it("stays on the form with the errors when a save is refused", async () => {
    const refused = { ok: false, message: "Please fix the marked fields.", fieldErrors: { bio: ["Too short."] } };
    saveMyTutorProfile.mockResolvedValue(refused);
    await expect(saveProfileAction(null, new FormData())).resolves.toEqual(refused);
  });
});