import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/logo";
import { PublicMenu } from "@/components/shell/public-menu";
import { PUBLIC_NAV } from "@/components/shell/public-nav";
import { Button } from "@/components/ui/button";
import { homeFor } from "@/lib/roles";
import { getCurrentUser } from "@/server/auth/session";

// The header of every public page (the home page, Find a tutor, Classes, About).
// The yellow button belongs to each page's own main action, so the header's buttons are grey.
export function PublicHeader() {
  return (
    <header className="bg-band">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-10">
        <Logo />
        {/* Phones (under 768px): a Menu button; the links open below, full width. */}
        <div className="contents md:hidden">
          <PublicMenu nav={PUBLIC_NAV}>
            <Suspense fallback={<SignedOut />}>
              <Account />
            </Suspense>
          </PublicMenu>
        </div>
        <div className="hidden flex-wrap items-center gap-2 md:flex">
          {/* Plain links: the lit-up NavLink reads the address, which public pages with an
                id in it only know per request. */}
          <nav aria-label="Main" className="flex items-center">
            {PUBLIC_NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="inline-flex min-h-11 items-center px-3.5 font-medium text-muted-foreground hover:text-foreground"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          {/* Who is signed in is only known per request, so it is read inside Suspense. */}
          <Suspense fallback={<SignedOut />}>
            <Account />
          </Suspense>
        </div>
      </div>
    </header>
  );
}

function SignedOut() {
  return (
    <>
      <Button asChild variant="ghost">
        <Link href="/sign-in">Sign in</Link>
      </Button>
      <Button asChild variant="secondary">
        <Link href="/sign-up">Join free</Link>
      </Button>
    </>
  );
}

// Signed in: a way back to your own area. Signed out: sign in or join.
async function Account() {
  const user = await getCurrentUser();
  if (!user) return <SignedOut />;
  return (
    <Button asChild variant="secondary">
      <Link href={homeFor(user.role)}>Your account</Link>
    </Button>
  );
}
