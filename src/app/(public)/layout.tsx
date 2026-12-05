import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { homeFor } from "@/lib/roles";
import { getCurrentUser } from "@/server/auth/session";

// Pages anyone can open, signed in or not.
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="bg-band">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-10">
          <Logo />
          <div className="flex flex-wrap items-center gap-2">
            {/* A plain link: the lit-up NavLink reads the address, which public pages
                with an id in it only know per request. */}
            <nav aria-label="Main">
              <Link
                href="/tutors"
                className="inline-flex min-h-11 items-center px-3.5 font-medium text-muted-foreground hover:text-foreground"
              >
                Find a tutor
              </Link>
            </nav>
            {/* Who is signed in is only known per request, so it is read inside Suspense. */}
            <Suspense fallback={<SignInLink />}>
              <AccountLink />
            </Suspense>
          </div>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-9 sm:px-10">{children}</main>
    </>
  );
}

function SignInLink() {
  return (
    <Button asChild variant="secondary">
      <Link href="/sign-in">Sign in</Link>
    </Button>
  );
}

// Signed in: a way back to your own area. Signed out: sign in.
async function AccountLink() {
  const user = await getCurrentUser();
  if (!user) return <SignInLink />;
  return (
    <Button asChild variant="secondary">
      <Link href={homeFor(user.role)}>Your account</Link>
    </Button>
  );
}