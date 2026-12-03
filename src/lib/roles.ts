// The three roles and where each one lands after signing in.
// No "server-only" here: the browser and the tests may use it too.
export const ROLES = ["STUDENT", "TUTOR", "ADMIN"] as const;
export type Role = (typeof ROLES)[number];

const HOME: Record<Role, string> = {
  STUDENT: "/student",
  TUTOR: "/tutor",
  ADMIN: "/admin",
};

// Unknown or missing role: the public home page.
export function homeFor(role: string | null | undefined): string {
  return role && Object.hasOwn(HOME, role) ? HOME[role as Role] : "/";
}