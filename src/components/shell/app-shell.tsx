import { Logo } from "@/components/logo";
import { NavLink } from "@/components/shell/nav-link";
import { SignOutButton } from "@/components/auth/sign-out-button";

export type NavItem = { href: string; label: string };

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

// The frame around every signed-in page: header band, then the page itself.
// The first nav item is the role's home page.
export function AppShell({ name, nav, children }: { name: string; nav: NavItem[]; children: React.ReactNode }) {
  return (
    <>
      <header className="bg-band">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-10">
          <Logo href={nav[0].href} />
          <div className="flex flex-wrap items-center gap-2">
            <nav aria-label="Main" className="flex flex-wrap items-center gap-1">
              {nav.map((item, i) => (
                <NavLink key={item.href} href={item.href} exact={i === 0}>
                  {item.label}
                </NavLink>
              ))}
            </nav>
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