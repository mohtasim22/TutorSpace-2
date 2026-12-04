// Subjects a tutor or course can be listed under. A fixed list keeps the search filters reliable.
export const SUBJECTS = [
  "Bangla",
  "English",
  "Mathematics",
  "Higher Mathematics",
  "Physics",
  "Chemistry",
  "Biology",
  "General Science",
  "ICT",
  "Programming",
  "Accounting",
  "Finance",
  "Economics",
  "Business Studies",
] as const;

export type Subject = (typeof SUBJECTS)[number];