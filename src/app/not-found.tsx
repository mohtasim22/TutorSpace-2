import Link from "next/link";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";

// Any address that doesn't exist, and any record that is gone or not yours to see.
export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-4 py-16">
      <Logo />
      <p aria-hidden className="font-heading text-8xl leading-none font-extrabold text-primary">
        404
      </p>
      <h1 className="text-4xl font-extrabold tracking-tight">This page isn&apos;t on the board.</h1>
      <p className="text-lg text-muted-foreground">
        The address may be mistyped, or the class or course may have ended or been taken down.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button asChild size="lg">
          <Link href="/">Go to the home page</Link>
        </Button>
        <Button asChild size="lg" variant="secondary">
          <Link href="/classes">Browse classes</Link>
        </Button>
      </div>
    </main>
  );
}
