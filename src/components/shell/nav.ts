import type { Role } from "@/lib/roles";

export type NavItem = { href: string; label: string };

// The header links for each role. The first one is the role's home page.
export const NAV: Record<Role, NavItem[]> = {
  STUDENT: [
    { href: "/student", label: "Home" },
    { href: "/student/bookings", label: "My classes" },
    { href: "/student/schedule", label: "Schedule" },
    { href: "/student/courses", label: "My courses" },
    { href: "/student/homework", label: "Homework" },
    { href: "/tutors", label: "Find a tutor" },
  ],
  TUTOR: [
    { href: "/tutor", label: "Home" },
    { href: "/tutor/courses", label: "Courses" },
    { href: "/tutor/schedule", label: "Schedule" },
    { href: "/tutor/earnings", label: "Earnings" },
    { href: "/tutor/reviews", label: "Reviews" },
    { href: "/tutor/profile", label: "Profile" },
  ],
  ADMIN: [
    { href: "/admin", label: "Home" },
    { href: "/admin/tutors", label: "Tutors" },
    { href: "/admin/users", label: "Users" },
    { href: "/admin/courses", label: "Courses" },
    { href: "/admin/bookings", label: "Bookings" },
    { href: "/admin/reviews", label: "Reviews" },
    { href: "/admin/payments", label: "Payments" },
  ],
};
