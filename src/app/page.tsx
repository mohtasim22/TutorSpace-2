import { Logo } from "@/components/logo";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 px-4 py-16 sm:px-8">
      <Logo />
      <h1 className="text-5xl leading-[1.05] font-extrabold tracking-tight sm:text-6xl">
        Sit in a real class.{" "}
        <span className="text-primary underline decoration-4 underline-offset-8">
          From home.
        </span>
      </h1>
      <p className="max-w-xl text-lg text-muted-foreground">
        Live classes with Bangladeshi tutors. Find a tutor and see their
        upcoming classes, book a seat and pay with card, bKash, Nagad or Rocket.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button asChild size="lg">
          <Link href="/tutors">Find a tutor</Link>
        </Button>
        <Button asChild size="lg" variant="secondary">
          <Link href="/sign-up">Create an account</Link>
        </Button>
        <Button asChild size="lg" variant="ghost">
          <Link href="/sign-in">Sign in</Link>
        </Button>
      </div>
    </main>
  );
}