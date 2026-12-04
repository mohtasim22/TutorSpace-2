import "server-only";
import { z } from "zod";
import { SUBJECTS } from "@/lib/subjects";
import type { TutorStatus } from "@/generated/prisma/enums";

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