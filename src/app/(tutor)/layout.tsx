import { Suspense } from "react";
import { AppShell, ShellLoading, type NavItem } from "@/components/shell/app-shell";
import { requireRole } from "@/server/auth/session";

// Every page in this group is for tutors only. Links are added here as pages are built.
const NAV: NavItem[] = [
  { href: "/tutor", label: "Home" },
  { href: "/tutor/courses", label: "Courses" },
  { href: "/tutor/profile", label: "Profile" },
];
export default function TutorLayout({ children }: { children: React.ReactNode }) {
  // Who is signed in is only known per request, so it is read inside Suspense.
  return (
    <Suspense fallback={<ShellLoading />}>
      <TutorShell>{children}</TutorShell>
    </Suspense>
  );
}

async function TutorShell({ children }: { children: React.ReactNode }) {
  const user = await requireRole("TUTOR");
  return (
    <AppShell name={user.name} nav={NAV}>
      {children}
    </AppShell>
  );
}