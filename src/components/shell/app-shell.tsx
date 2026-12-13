import Link from "next/link";
import { Bell } from "lucide-react";
import { Logo } from "@/components/logo";
import type { NavItem } from "@/components/shell/nav";
import { MobileMenu } from "@/components/shell/mobile-menu";
import { NavLink } from "@/components/shell/nav-link";
import { SignOutButton } from "@/components/auth/sign-out-button";

export type { NavItem } from "@/components/shell/nav";

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

// The frame around every signed-in page: header band, then the page itself.
// The first nav item is the role's home page. The bell shows how many notifications are unread.
export function AppShell({
  name,
  nav,
  unread,
  children,
}: {
  name: string;
  nav: NavItem[];
  unread: number;
  children: React.ReactNode;
}) {
  return (
    <>
      <header className="bg-band">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-10">
          <Logo href={nav[0].href} />
          {/* Phones (under 768px): the bell and a Menu button; the links open below, full width. */}
          <div className="ml-auto flex items-center md:hidden">
            <NotificationBell unread={unread} />
          </div>
          <div className="contents md:hidden">
            <MobileMenu nav={nav} name={name} />
          </div>
          <div className="hidden flex-wrap items-center gap-2 md:flex">
            <nav aria-label="Main" className="flex flex-wrap items-center gap-1">
              {nav.map((item, i) => (
                <NavLink key={item.href} href={item.href} exact={i === 0}>
                  {item.label}
                </NavLink>
              ))}
            </nav>
            <NotificationBell unread={unread} />
            <span
              title={name}
              className="ml-2 flex size-9 items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground"
            >
              {initials(name)}
            </span>
            <SignOutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-9 sm:px-10">{children}</main>
    </>
  );
}

// A link to the notifications page, with the unread count on it (none: no number).
function NotificationBell({ unread }: { unread: number }) {
  const label = unread === 0 ? "Notifications" : `Notifications, ${unread} unread`;
  return (
    <Link
      href="/notifications"
      aria-label={label}
      title={label}
      className="relative inline-flex size-11 items-center justify-center rounded-md text-muted-foreground hover:bg-raised hover:text-foreground"
    >
      <Bell aria-hidden className="size-5" />
      {unread > 0 && (
        <span className="absolute top-1 right-0.5 min-w-5 rounded-md bg-primary px-1 text-center text-xs leading-5 font-bold text-primary-foreground tabular-nums">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}

// Shown for a moment while the server checks who is signed in.
export function ShellLoading() {
  return (
    <>
      <header className="bg-band">
        <div className="mx-auto flex w-full max-w-6xl items-center px-4 py-3 sm:px-10">
          <Logo />
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 py-9 text-muted-foreground sm:px-10">Loading…</main>
    </>
  );
}