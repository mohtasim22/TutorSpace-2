import { describe, expect, it } from "vitest";
import { statusAfterSave, tutorProfileSchema } from "@/server/tutors/rules";

const valid = {
  displayName: "  Nusrat Akter ",
  headline: "HSC Physics, 6 years of teaching",
  bio: "I teach HSC Physics with past papers and small live classes, one topic per week.",
  qualification: "BSc Physics, University of Dhaka",
  subjects: ["Physics", "Higher Mathematics"],
};

describe("tutorProfileSchema", () => {
  it("accepts a complete profile and trims spaces", () => {
    const result = tutorProfileSchema.parse(valid);
    expect(result.displayName).toBe("Nusrat Akter");
  });

  it("keeps only the allowed fields, so status or user id can never come from the form", () => {
    const result = tutorProfileSchema.parse({ ...valid, status: "APPROVED", userId: "someone-else" });
    expect(result).not.toHaveProperty("status");
    expect(result).not.toHaveProperty("userId");
  });

  it("refuses a short bio, a subject not on the list, and no or too many subjects", () => {
    expect(tutorProfileSchema.safeParse({ ...valid, bio: "Hi" }).success).toBe(false);
    expect(tutorProfileSchema.safeParse({ ...valid, subjects: ["Astrology"] }).success).toBe(false);
    expect(tutorProfileSchema.safeParse({ ...valid, subjects: [] }).success).toBe(false);
    const six = ["Bangla", "English", "Physics", "Chemistry", "Biology", "ICT"];
    expect(tutorProfileSchema.safeParse({ ...valid, subjects: six }).success).toBe(false);
  });
});

describe("statusAfterSave", () => {
  it("sends a new or rejected profile to the admin, and keeps an approved one approved", () => {
    expect(statusAfterSave(null)).toBe("PENDING");
    expect(statusAfterSave("PENDING")).toBe("PENDING");
    expect(statusAfterSave("REJECTED")).toBe("PENDING");
    expect(statusAfterSave("APPROVED")).toBe("APPROVED");
  });
});