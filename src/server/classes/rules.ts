import "server-only";
import { z } from "zod";
import { fromDhakaInput } from "@/lib/time";

// A whole number typed into a form field (forms send text, so it is converted first).
function wholeNumber(empty: string) {
  return z.coerce.number(empty).int("Whole numbers only.");
}

// What a tutor may write on a class. The course, the tutor and the end time never come
// from the form: the end is worked out from the start and the length.
export const classSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "At least 3 characters, for example \"Newton's laws\".")
    .max(100, "At most 100 characters."),
  description: z
    .string()
    .trim()
    .max(1000, "At most 1000 characters.")
    .transform((text) => text || null),
  // Typed in Bangladesh time, stored as the UTC moment.
  startsAt: z.string().transform((value, ctx) => {
    const date = fromDhakaInput(value);
    if (!date) {
      ctx.addIssue({ code: "custom", message: "Pick a date and a time." });
      return z.NEVER;
    }
    return date;
  }),
  durationMinutes: wholeNumber("Enter the length in minutes.")
    .min(15, "At least 15 minutes.")
    .max(240, "At most 4 hours (240 minutes)."),
  capacity: wholeNumber("Enter the room limit.").min(1, "At least 1 seat.").max(50, "At most 50 seats."),
  priceBdt: wholeNumber("Enter the price per seat.")
    .min(10, "At least ৳10, the payment gateway's minimum.")
    .max(50_000, "At most ৳50,000."),
});

export type ClassInput = z.infer<typeof classSchema>;

// A class locks when it starts: from that moment it can't be edited or deleted.
// The same test refuses a new or moved start time that is not in the future.
export function hasStarted(startsAt: Date, now: Date): boolean {
  return now.getTime() >= startsAt.getTime();
}

export function endTime(startsAt: Date, durationMinutes: number): Date {
  return new Date(startsAt.getTime() + durationMinutes * 60_000);
}