import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/logo";
import { AppShell, ShellLoading } from "@/components/shell/app-shell";
import { NAV } from "@/components/shell/nav";
import { Button } from "@/components/ui/button";
import type { Role } from "@/lib/roles";
import { getCurrentUser } from "@/server/auth/session";
import { unreadCount } from "@/server/notifications/notifications";

// Pages every role uses (a course's space, notifications), each in the frame of the person's
// own area. Each page checks for itself who may see it; signed out, it asks to sign in.
export default function SharedLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ShellLoading />}>
      <SharedShell>{children}</SharedShell>
    </Suspense>
  );
}

async function SharedShell({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user || user.status !== "ACTIVE") {
    return (
      <>
        <header className="bg-band">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-10">
            <Logo />
            <Button asChild variant="secondary">
              <Link href="/sign-in">Sign in</Link>
            </Button>
          </div>
        </header>
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-9 sm:px-10">{children}</main>
      </>
    );
  }
  return (
    <AppShell name={user.name} nav={NAV[user.role as Role]} unread={await unreadCount(user.id)}>
      {children}
    </AppShell>
  );
}
