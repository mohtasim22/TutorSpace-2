import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { Logo } from "@/components/logo";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Your account · TutorSpace" };

// A simple check page for M1 · Stage 4. Stage 5 replaces it with real dashboards.
export default function AccountPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 px-4 py-12">
      <Logo />
      <Suspense fallback={<p className="text-muted-foreground">Checking your sign-in…</p>}>
        <AccountDetails />
      </Suspense>
    </main>
  );
}

async function AccountDetails() {
  // The session is read on the server from the request's cookie.
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-4xl font-extrabold tracking-tight">You are not signed in</h1>
        <div>
          <Button asChild>
            <Link href="/sign-in">Sign in</Link>
          </Button>
        </div>
      </div>
    );
  }

  const { user } = session;
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-4xl font-extrabold tracking-tight">Hi, {user.name}</h1>
      <div className="flex flex-col gap-3 rounded-xl bg-card p-5">
        <p>
          <span className="text-muted-foreground">Email: </span>
          {user.email}
        </p>
        <p className="flex items-center gap-2">
          <span className="text-muted-foreground">Role:</span>
          <Badge>{user.role}</Badge>
        </p>
      </div>
      <div>
        <SignOutButton />
      </div>
    </div>
  );
}