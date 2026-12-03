import { describe, expect, it } from "vitest";
import { homeFor } from "@/lib/roles";

describe("homeFor", () => {
  it("sends each role to its own area", () => {
    expect(homeFor("STUDENT")).toBe("/student");
    expect(homeFor("TUTOR")).toBe("/tutor");
    expect(homeFor("ADMIN")).toBe("/admin");
  });

  it("sends an unknown or missing role to the public home page", () => {
    expect(homeFor("SUPERUSER")).toBe("/");
    expect(homeFor("student")).toBe("/"); // roles are exact, upper case
    expect(homeFor("toString")).toBe("/"); // a built-in name is not a role
    expect(homeFor(null)).toBe("/");
    expect(homeFor(undefined)).toBe("/");
  });
});