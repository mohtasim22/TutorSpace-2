import "server-only";
import { z } from "zod";
import { fromDhakaInput } from "@/lib/time";

// What a tutor may write on a homework. The course never comes from the form.
export const homeworkSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "At least 3 characters, for example \"Problem set 1\".")
    .max(120, "At most 120 characters."),
  instructions: z
    .string()
    .trim()
    .min(10, "Tell students what to do: at least 10 characters.")
    .max(4000, "At most 4000 characters."),
  // Typed in Bangladesh time, stored as the UTC moment.
  dueAt: z.string().transform((value, ctx) => {
    const date = fromDhakaInput(value);
    if (!date) {
      ctx.addIssue({ code: "custom", message: "Pick a date and a time." });
      return z.NEVER;
    }
    return date;
  }),
  maxPoints: z.coerce
    .number("Enter the full mark.")
    .int("Whole numbers only.")
    .min(1, "At least 1 point.")
    .max(100, "At most 100 points."),
});

export type HomeworkInput = z.infer<typeof homeworkSchema>;

// What a student may send with their work.
export const submissionSchema = z.object({
  fileName: z
    .string()
    .trim()
    .min(1, "Choose a file.")
    .transform((name) => name.slice(0, 120)),
  note: z
    .string()
    .trim()
    .max(1000, "A note can have at most 1000 characters.")
    .transform((text) => text || null),
});

// A grade, checked against the homework's own full mark.
export function gradeSchema(maxPoints: number) {
  return z.object({
    points: z.coerce
      .number("Enter the points.")
      .int("Whole points only.")
      .min(0, "At least 0.")
      .max(maxPoints, `At most ${maxPoints}, the full mark.`),
    feedback: z
      .string()
      .trim()
      .max(2000, "Feedback can have at most 2000 characters.")
      .transform((text) => text || null),
  });
}

// Work handed in after the due time is still accepted, and marked "Late".
export function isLate(submittedAt: Date, dueAt: Date): boolean {
  return submittedAt.getTime() > dueAt.getTime();
}

// Where a student's homework stands, for the lists.
export type HomeworkState = "to-do" | "overdue" | "handed-in" | "graded";
export function homeworkState(
  submission: { gradedAt: Date | null } | null,
  dueAt: Date,
  now: Date,
): HomeworkState {
  if (!submission) return now.getTime() > dueAt.getTime() ? "overdue" : "to-do";
  return submission.gradedAt ? "graded" : "handed-in";
}
