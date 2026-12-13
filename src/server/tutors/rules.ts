import "server-only";
import { z } from "zod";
import { SUBJECTS } from "@/lib/subjects";
import type { TutorStatus } from "@/generated/prisma/enums";

// A tutor the public can see and book: approved by an admin, with an account that isn't
// suspended (M7). Used by Find a tutor, the tutor's page, the class page and booking.
export const LISTED_TUTOR = { status: "APPROVED", user: { status: "ACTIVE" } } as const;

// What a tutor may write on their own profile. Anything not named here
// (status, review note, user id) can never be set from the form.
export const tutorProfileSchema = z.object({
  displayName: z.string().trim().min(2, "At least 2 characters.").max(60, "At most 60 characters."),
  headline: z
    .string()
    .trim()
    .min(10, "At least 10 characters, for example \"HSC Physics, 6 years of teaching\".")
    .max(120, "At most 120 characters."),
  bio: z
    .string()
    .trim()
    .min(50, "Tell students a little more: at least 50 characters.")
    .max(2000, "At most 2000 characters."),
  qualification: z.string().trim().min(2, "Add your qualification.").max(200, "At most 200 characters."),
  subjects: z
    .array(z.enum(SUBJECTS, "Pick subjects from the list."))
    .min(1, "Pick at least one subject.")
    .max(5, "Pick up to 5 subjects."),
});

export type TutorProfileInput = z.infer<typeof tutorProfileSchema>;

// Approval after a save: a new or rejected profile goes (back) to the admin;
// an approved tutor stays approved when fixing a typo.
export function statusAfterSave(current: TutorStatus | null): TutorStatus {
  return current === "APPROVED" ? "APPROVED" : "PENDING";
}


// What an admin sends when reviewing a tutor. A rejection must say why,
// because the tutor reads the reason and needs to know what to fix.
const reviewFields = {
  profileId: z.string().min(1),
  // When the admin opened the profile. If the tutor saved changes since then, the decision is refused.
  seenAt: z.iso.datetime(),
};

export const tutorReviewSchema = z.discriminatedUnion("decision", [
  z.object({ ...reviewFields, decision: z.literal("APPROVE") }),
  z.object({
    ...reviewFields,
    decision: z.literal("REJECT"),
    note: z
      .string()
      .trim()
      .min(10, "Tell the tutor what to fix: at least 10 characters.")
      .max(500, "At most 500 characters."),
  }),
]);

export type TutorReview = z.infer<typeof tutorReviewSchema>;

// Which statuses each decision can start from: a waiting profile can be approved or
// rejected, and an approved tutor can lose approval. A rejected profile waits for the
// tutor to fix it and save, which sends it back as PENDING.
export function reviewableStatuses(decision: TutorReview["decision"]): TutorStatus[] {
  return decision === "APPROVE" ? ["PENDING"] : ["PENDING", "APPROVED"];
}