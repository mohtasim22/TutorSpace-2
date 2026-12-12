import { Suspense } from "react";
import { AppShell, ShellLoading } from "@/components/shell/app-shell";
import { NAV } from "@/components/shell/nav";
import { requireRole } from "@/server/auth/session";
import { unreadCount } from "@/server/notifications/notifications";


// Every page in this group is for students only (header links: src/components/shell/nav.ts).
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
    <AppShell name={user.name} nav={NAV.STUDENT} unread={await unreadCount(user.id)}>
      {children}
    </AppShell>
  );
}