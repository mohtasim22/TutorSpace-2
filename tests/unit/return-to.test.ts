import { describe, expect, it } from "vitest";
import { afterSignIn, safeReturnPath } from "@/lib/return-to";

describe("safeReturnPath", () => {
  it("keeps a path on this site", () => {
    expect(safeReturnPath("/classes/abc")).toBe("/classes/abc");
    expect(safeReturnPath("/tutors?subject=Physics")).toBe("/tutors?subject=Physics");
  });

  it("refuses anything that could lead to another site", () => {
    expect(safeReturnPath("https://evil.example")).toBeNull();
    expect(safeReturnPath("//evil.example")).toBeNull();
    expect(safeReturnPath("/\\evil.example")).toBeNull();
    expect(safeReturnPath("javascript:alert(1)")).toBeNull();
    expect(safeReturnPath("/classes/abc\nSet-Cookie: x")).toBeNull();
    expect(safeReturnPath("/" + "a".repeat(300))).toBeNull();
    expect(safeReturnPath("")).toBeNull();
    expect(safeReturnPath(null)).toBeNull();
  });
});

describe("afterSignIn", () => {
  it("carries a safe ?next on to /account", () => {
    expect(afterSignIn("?next=%2Fclasses%2Fabc")).toBe("/account?next=%2Fclasses%2Fabc");
  });

  it("drops an unsafe or missing one", () => {
    expect(afterSignIn("?next=https%3A%2F%2Fevil.example")).toBe("/account");
    expect(afterSignIn("")).toBe("/account");
  });
});
