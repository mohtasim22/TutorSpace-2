// When a live class can be entered: from 15 minutes before the start to 15 minutes after the
// end (so people can settle in, and an overrun isn't cut off). One definition, used by the
// server's access check and by the pages that show a Join button.
// No "server-only" here: the pages use it to decide which button to show; the server still
// checks again when someone actually opens the class.
export const OPENS_BEFORE_MS = 15 * 60_000;
export const CLOSES_AFTER_MS = 15 * 60_000;

export type LiveWindow = "before" | "open" | "ended";

export function opensAt(startsAt: Date): Date {
  return new Date(startsAt.getTime() - OPENS_BEFORE_MS);
}

export function closesAt(endsAt: Date): Date {
  return new Date(endsAt.getTime() + CLOSES_AFTER_MS);
}

// Both edges are inside the window: exactly 15 minutes before the start is open, and so is
// exactly 15 minutes after the end.
export function liveWindow(cls: { startsAt: Date; endsAt: Date }, now: Date): LiveWindow {
  if (now < opensAt(cls.startsAt)) return "before";
  if (now > closesAt(cls.endsAt)) return "ended";
  return "open";
}
