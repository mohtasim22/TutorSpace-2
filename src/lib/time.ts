// Times are stored in UTC and always shown in Bangladesh time.
// Bangladesh is UTC+6 all year (no daylight saving), so the offset is fixed.
export const TIME_ZONE = "Asia/Dhaka";
const DHAKA_OFFSET = "+06:00";

function hourInDhaka(date: Date): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: TIME_ZONE }).format(date),
  );
}

export function greeting(now: Date = new Date()): string {
  const hour = hourInDhaka(now);
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

// ---------- Form fields: <input type="datetime-local"> ----------

// The UTC moment → "2026-12-13T18:00" in Dhaka time (the value a datetime-local field shows).
export function toDhakaInput(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
}

// "2026-12-13T18:00" typed in Dhaka time → the UTC moment, or null if it is not a real
// date and time. The browser's own time zone is ignored: a tutor abroad still types Dhaka time.
export function fromDhakaInput(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(`${value}:00${DHAKA_OFFSET}`);
  if (Number.isNaN(date.getTime())) return null;
  // Refuse dates that do not exist, such as 30 February, which JavaScript would roll over.
  return toDhakaInput(date) === value ? date : null;
}

// ---------- Showing times the way people say them ----------

// "Fri 13 Dec"
export function formatDay(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date);
}

// "6:00 pm"
export function formatClock(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
    .format(date)
    .replace(/\s?([AP])M$/, (_, ap: string) => ` ${ap.toLowerCase()}m`);
}

// "Fri 13 Dec · 6:00 pm to 7:30 pm" (the end day is added only if the class crosses midnight)
export function formatClassTime(startsAt: Date, endsAt: Date): string {
  const sameDay = formatDay(startsAt) === formatDay(endsAt);
  const end = sameDay ? formatClock(endsAt) : `${formatDay(endsAt)} ${formatClock(endsAt)}`;
  return `${formatDay(startsAt)} · ${formatClock(startsAt)} to ${end}`;
}
// ---------- Days in Bangladesh time ----------

// The UTC moment when the Dhaka day holding `date` began (00:00 in Dhaka).
export function dhakaDayStart(date: Date): Date {
  return new Date(`${toDhakaInput(date).slice(0, 10)}T00:00:00${DHAKA_OFFSET}`);
}

// Whole days later (Dhaka has no daylight saving, so a day is always 24 hours).
export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

// "Today", "Tomorrow", or "Fri 13 Dec", for the day a class starts.
export function dayLabel(date: Date, now: Date): string {
  const day = dhakaDayStart(date).getTime();
  const today = dhakaDayStart(now).getTime();
  if (day === today) return "Today";
  if (day === addDays(new Date(today), 1).getTime()) return "Tomorrow";
  return formatDay(date);
}

// The two lines of a day badge: "FRI" and "13".
export function dayBadge(date: Date): { weekday: string; day: string } {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, weekday: "short", day: "numeric" }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return { weekday: part("weekday").toUpperCase(), day: part("day") };
}
