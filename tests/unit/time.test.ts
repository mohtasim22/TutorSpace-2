import { describe, expect, it } from "vitest";
import {
  addDays,
  dayBadge,
  dayLabel,
  dhakaDayStart,
  formatClassTime,
  formatClock,
  formatDay,
  fromDhakaInput,
  greeting,
  toDhakaInput,
} from "@/lib/time";

// Times are stored in UTC; Bangladesh is UTC+6 all year (no daylight saving).
describe("greeting", () => {
  it("uses the hour in Dhaka, not the server's clock", () => {
    expect(greeting(new Date("2026-12-03T02:00:00Z"))).toBe("Good morning"); // 8:00 am in Dhaka
    expect(greeting(new Date("2026-12-03T06:00:00Z"))).toBe("Good afternoon"); // 12:00 pm
    expect(greeting(new Date("2026-12-03T11:00:00Z"))).toBe("Good evening"); // 5:00 pm
  });

  it("is already the next morning in Dhaka while UTC is still the evening before", () => {
    expect(greeting(new Date("2026-12-02T18:30:00Z"))).toBe("Good morning"); // 12:30 am, 3 Dec, in Dhaka
  });

  it("changes exactly on the hour", () => {
    expect(greeting(new Date("2026-12-03T05:59:59Z"))).toBe("Good morning"); // 11:59 am
    expect(greeting(new Date("2026-12-03T10:59:59Z"))).toBe("Good afternoon"); // 4:59 pm
  });
});

describe("fromDhakaInput", () => {
  it("reads a time typed in Dhaka and stores it as UTC", () => {
    expect(fromDhakaInput("2026-12-13T18:00")?.toISOString()).toBe("2026-12-13T12:00:00.000Z");
  });

  it("moves to the day before in UTC for times before 6 am in Dhaka", () => {
    expect(fromDhakaInput("2026-12-13T05:30")?.toISOString()).toBe("2026-12-12T23:30:00.000Z");
  });

  it("refuses anything that is not a real date and time", () => {
    expect(fromDhakaInput("")).toBeNull();
    expect(fromDhakaInput("tomorrow 6pm")).toBeNull();
    expect(fromDhakaInput("2026-02-30T10:00")).toBeNull(); // no 30 February
    expect(fromDhakaInput("2026-12-13T24:00")).toBeNull();
    expect(fromDhakaInput("2026-12-13T18:00Z")).toBeNull(); // a time zone may not be smuggled in
  });

  it("round-trips with toDhakaInput, which fills an edit form", () => {
    const stored = new Date("2026-12-13T12:00:00Z");
    expect(toDhakaInput(stored)).toBe("2026-12-13T18:00");
    expect(fromDhakaInput(toDhakaInput(stored))?.getTime()).toBe(stored.getTime());
  });
});

describe("showing class times", () => {
  const start = new Date("2026-12-11T12:00:00Z"); // Fri 11 Dec, 6:00 pm in Dhaka
  const end = new Date("2026-12-11T13:30:00Z"); // 7:30 pm

  it("writes days and times the way people say them, in Dhaka time", () => {
    expect(formatDay(start)).toBe("Fri 11 Dec");
    expect(formatClock(start)).toBe("6:00 pm");
    expect(formatClock(new Date("2026-12-11T06:05:00Z"))).toBe("12:05 pm");
    expect(formatClock(new Date("2026-12-10T18:05:00Z"))).toBe("12:05 am"); // just after midnight in Dhaka
  });

  it("joins start and end, naming the end day only when the class crosses midnight", () => {
    expect(formatClassTime(start, end)).toBe("Fri 11 Dec · 6:00 pm to 7:30 pm");
    const late = new Date("2026-12-11T17:00:00Z"); // 11:00 pm
    const afterMidnight = new Date("2026-12-11T18:30:00Z"); // 12:30 am, Sat 12 Dec
    expect(formatClassTime(late, afterMidnight)).toBe("Fri 11 Dec · 11:00 pm to Sat 12 Dec 12:30 am");
  });
});
describe("days in Bangladesh time", () => {
  it("a Dhaka day starts at 18:00 UTC the evening before", () => {
    // 1:30 am on Mon 14 Dec in Dhaka is still Sunday 19:30 UTC.
    expect(dhakaDayStart(new Date("2026-12-13T19:30:00Z"))).toEqual(new Date("2026-12-13T18:00:00Z"));
    expect(dhakaDayStart(new Date("2026-12-13T17:59:00Z"))).toEqual(new Date("2026-12-12T18:00:00Z"));
    expect(addDays(new Date("2026-12-13T18:00:00Z"), 7)).toEqual(new Date("2026-12-20T18:00:00Z"));
  });

  it("labels a class's day as today, tomorrow or the date, by the Dhaka calendar", () => {
    const now = new Date("2026-12-13T15:00:00Z"); // Sun 9:00 pm
    expect(dayLabel(new Date("2026-12-13T17:00:00Z"), now)).toBe("Today"); // 11:00 pm
    expect(dayLabel(new Date("2026-12-13T18:30:00Z"), now)).toBe("Tomorrow"); // Mon 12:30 am
    expect(dayLabel(new Date("2026-12-15T12:00:00Z"), now)).toBe("Tue 15 Dec");
  });

  it("day badge: weekday and date in Dhaka", () => {
    expect(dayBadge(new Date("2026-12-13T19:00:00Z"))).toEqual({ weekday: "MON", day: "14" });
  });
});
