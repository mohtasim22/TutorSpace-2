import { describe, expect, it } from "vitest";
import { greeting } from "@/lib/time";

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