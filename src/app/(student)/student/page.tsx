import type { Metadata } from "next";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { greeting } from "@/lib/time";
import { requireRole } from "@/server/auth/session";
import { pageNow } from "@/server/time";
import { Button } from "@/components/ui/button";
import Link from "next/link";

export const metadata: Metadata = { title: "Home · TutorSpace" };

export default async function StudentHomePage() {
  // The layout checks too, but a layout is not re-run when you move between
  // pages, so every page checks for itself.
  const user = await requireRole("STUDENT");
  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">
        {greeting(await pageNow())}, {user.name.split(" ")[0]}.
      </h1>
      <Empty className="bg-card">
        <EmptyHeader>
          <EmptyTitle className="text-xl font-bold">No classes yet</EmptyTitle>
          <EmptyDescription className="text-base">
            Classes you book will show here, with a Join button that opens 15
            minutes before the start.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
      <div>
        <Button asChild size="lg">
          <Link href="/tutors">Find a tutor</Link>
        </Button>
      </div>
    </>
  );
}
