import { describe, expect, it } from "vitest";
import { formatBdt } from "@/lib/money";

describe("formatBdt", () => {
  it("writes whole taka with the taka sign", () => {
    expect(formatBdt(10)).toBe("৳10");
    expect(formatBdt(900)).toBe("৳900");
    expect(formatBdt(1500)).toBe("৳1,500");
  });

  it("groups large amounts in lakhs, as written in Bangladesh", () => {
    expect(formatBdt(50000)).toBe("৳50,000");
    expect(formatBdt(150000)).toBe("৳1,50,000");
  });
});