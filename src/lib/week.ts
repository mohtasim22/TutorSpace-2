import { addDays, dhakaDayStart, fromDhakaInput, toDhakaInput } from "@/lib/time";

// Weeks for the Schedule pages: Saturday to Friday, as the week runs in Bangladesh, in
// Bangladesh time. Plain functions (no database), so they are easy to test.

const DHAKA_MS = 6 * 3600_000;

// The Saturday 00:00 (Dhaka) of the week that holds `date`.
export function weekStart(date: Date): Date {
  const day = dhakaDayStart(date);
  const weekday = new Date(day.getTime() + DHAKA_MS).getUTCDay(); // 0 Sunday … 6 Saturday, in Dhaka
  return addDays(day, -((weekday + 1) % 7));
}

// ?week=2026-12-12 → that week; anything else (or more than two years away) → this week.
export function parseWeek(value: string | string[] | undefined, now: Date): Date {
  const text = Array.isArray(value) ? value[0] : value;
  const date = text && /^\d{4}-\d{2}-\d{2}$/.test(text) ? fromDhakaInput(`${text}T12:00`) : null;
  if (!date || Math.abs(date.getTime() - now.getTime()) > 2 * 365 * 86_400_000) return weekStart(now);
  return weekStart(date);
}

// "2026-12-12", for links to another week.
export function weekParam(start: Date): string {
  return toDhakaInput(start).slice(0, 10);
}

// The seven days of the week, each with its items (already in time order).
export function groupByDay<T extends { startsAt: Date }>(start: Date, items: T[]): { day: Date; items: T[] }[] {
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(start, i);
    const next = addDays(day, 1);
    return { day, items: items.filter((item) => item.startsAt >= day && item.startsAt < next) };
  });
}
