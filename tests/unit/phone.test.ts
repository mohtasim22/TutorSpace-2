import { describe, expect, it } from "vitest";
import { normalisePhone } from "@/lib/phone";

describe("normalisePhone", () => {
  it("accepts the ways people type a Bangladeshi mobile number, and saves one form", () => {
    expect(normalisePhone("01712345678")).toBe("01712345678");
    expect(normalisePhone("01712 345678")).toBe("01712345678");
    expect(normalisePhone("01712-345678")).toBe("01712345678");
    expect(normalisePhone("+880 1712 345678")).toBe("01712345678");
    expect(normalisePhone("8801312345678")).toBe("01312345678");
  });

  it("refuses anything else", () => {
    expect(normalisePhone("")).toBeNull();
    expect(normalisePhone("0171234567")).toBeNull(); // 10 digits
    expect(normalisePhone("017123456789")).toBeNull(); // 12 digits
    expect(normalisePhone("01212345678")).toBeNull(); // no operator starts with 2
    expect(normalisePhone("02 9123456")).toBeNull(); // a landline
    expect(normalisePhone("+44 7700 900123")).toBeNull();
    expect(normalisePhone("01712a45678")).toBeNull();
  });
});
