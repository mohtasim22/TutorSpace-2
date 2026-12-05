import "server-only";
import { z } from "zod";
import { SUBJECTS } from "@/lib/subjects";

// What a tutor may write on a course. The tutor and the status never come from the form.
export const courseSchema = z.object({
  title: z
    .string()
    .trim()
    .min(5, "At least 5 characters, for example \"HSC Physics: Mechanics\".")
    .max(100, "At most 100 characters."),
  subject: z.enum(SUBJECTS, "Pick a subject from the list."),
  description: z
    .string()
    .trim()
    .min(30, "Tell students what the course covers: at least 30 characters.")
    .max(2000, "At most 2000 characters."),
});

export type CourseInput = z.infer<typeof courseSchema>;