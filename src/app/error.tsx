"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";

// Shown when a page fails on the server (for example the database didn't answer). Nothing
// about the error itself is shown; the server log has it.
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-4 py-16">
      <h1 className="text-4xl font-extrabold tracking-tight">Something went wrong.</h1>
      <p className="text-lg text-muted-foreground">
        The page couldn&apos;t be loaded just now. Try again in a moment; if it keeps happening, go back to the home page.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button size="lg" onClick={reset}>
          Try again
        </Button>
        <Button asChild size="lg" variant="secondary">
          <Link href="/">Home page</Link>
        </Button>
      </div>
    </main>
  );
}
