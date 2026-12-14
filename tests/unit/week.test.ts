import { describe, expect, it } from "vitest";
import { groupByDay, parseWeek, weekParam, weekStart } from "@/lib/week";

// Sun 13 Dec 2026, 9:00 pm in Dhaka (15:00 UTC).
const now = new Date("2026-12-13T15:00:00Z");
// Sat 12 Dec 2026, 00:00 in Dhaka.
const saturday = new Date("2026-12-11T18:00:00Z");

describe("weekStart", () => {
  it("is the Saturday 00:00 in Dhaka of the week holding the date", () => {
    expect(weekStart(now)).toEqual(saturday);
    // Saturday itself, just after midnight in Dhaka (still Friday in UTC).
    expect(weekStart(new Date("2026-12-11T18:30:00Z"))).toEqual(saturday);
    // Friday 11:30 pm in Dhaka is the end of the week before.
    expect(weekStart(new Date("2026-12-11T17:30:00Z"))).toEqual(new Date("2026-12-04T18:00:00Z"));
    // Next Friday, late in the evening, is still this week.
    expect(weekStart(new Date("2026-12-18T17:00:00Z"))).toEqual(saturday);
  });
});

describe("parseWeek and weekParam", () => {
  it("reads ?week=YYYY-MM-DD as the week holding that day", () => {
    expect(parseWeek("2026-12-15", now)).toEqual(saturday);
    expect(parseWeek(["2026-12-19"], now)).toEqual(new Date("2026-12-18T18:00:00Z"));
    expect(weekParam(saturday)).toBe("2026-12-12");
  });

  it("anything else, or more than two years away, is this week", () => {
    for (const bad of [undefined, "", "next", "2026-13-40", "12/12/2026", "1999-01-01", "2031-01-01"]) {
      expect(parseWeek(bad, now)).toEqual(saturday);
    }
  });
});

describe("groupByDay", () => {
  it("puts each item on its Dhaka day, seven days from Saturday", () => {
    const items = [
      { id: "a", startsAt: new Date("2026-12-11T18:00:00Z") }, // Sat 00:00
      { id: "b", startsAt: new Date("2026-12-13T15:00:00Z") }, // Sun 9:00 pm
      { id: "c", startsAt: new Date("2026-12-13T18:30:00Z") }, // Mon 00:30 (still Sunday in UTC)
      { id: "d", startsAt: new Date("2026-12-18T18:00:00Z") }, // the next Saturday: not this week
    ];
    const days = groupByDay(saturday, items);
    expect(days).toHaveLength(7);
    expect(days.map((d) => d.items.map((i) => i.id))).toEqual([["a"], ["b"], ["c"], [], [], [], []]);
    expect(days[6].day).toEqual(new Date("2026-12-17T18:00:00Z")); // Fri 18
  });
});
