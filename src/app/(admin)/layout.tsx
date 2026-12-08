import { Suspense } from "react";
import { AppShell, ShellLoading, type NavItem } from "@/components/shell/app-shell";
import { requireRole } from "@/server/auth/session";

// Every page in this group is for admins only. Links are added here as pages are built.
const NAV: NavItem[] = [
  { href: "/admin", label: "Home" },
  { href: "/admin/tutors", label: "Tutors" },
  { href: "/admin/payments", label: "Payments" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  // Who is signed in is only known per request, so it is read inside Suspense.
  return (
    <Suspense fallback={<ShellLoading />}>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}

async function AdminShell({ children }: { children: React.ReactNode }) {
  const user = await requireRole("ADMIN");
  return (
    <AppShell name={user.name} nav={NAV}>
      {children}
    </AppShell>
  );
}