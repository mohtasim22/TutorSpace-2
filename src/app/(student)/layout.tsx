import { Suspense } from "react";
import { AppShell, ShellLoading, type NavItem } from "@/components/shell/app-shell";
import { requireRole } from "@/server/auth/session";

// Every page in this group is for students only. Links are added here as pages are built.
const NAV: NavItem[] = [
  { href: "/student", label: "Home" },
  { href: "/student/bookings", label: "My classes" },
  { href: "/tutors", label: "Find a tutor" },
];

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  // Who is signed in is only known per request, so it is read inside Suspense.
  return (
    <Suspense fallback={<ShellLoading />}>
      <StudentShell>{children}</StudentShell>
    </Suspense>
  );
}

async function StudentShell({ children }: { children: React.ReactNode }) {
  const user = await requireRole("STUDENT");
  return (
    <AppShell name={user.name} nav={NAV}>
      {children}
    </AppShell>
  );
}