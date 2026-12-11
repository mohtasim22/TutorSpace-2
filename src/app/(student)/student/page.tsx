import type { Metadata } from "next";
import Link from "next/link";
import { BookingCard } from "@/components/booking/booking-card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { greeting } from "@/lib/time";
import { requireRole } from "@/server/auth/session";
import { listMyBookings } from "@/server/booking/mine";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Home · TutorSpace" };

export default async function StudentHomePage() {
  // The layout checks too, but a layout is not re-run when you move between
  // pages, so every page checks for itself.
  const user = await requireRole("STUDENT");
  const now = await pageNow();
  const { upcoming } = await listMyBookings(now);
  const next = upcoming.slice(0, 3);

  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">
        {greeting(now)}, {user.name.split(" ")[0]}.
      </h1>
      {next.length === 0 ? (
        <Empty className="bg-card">
          <EmptyHeader>
            <EmptyTitle className="text-xl font-bold">No classes yet</EmptyTitle>
            <EmptyDescription className="text-base">
              Classes you book will show here, with a Join button that opens 15 minutes before the start.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <section aria-labelledby="next" className="flex max-w-2xl flex-col gap-3">
          <h2 id="next" className="font-heading text-2xl font-bold">
            Your next classes
          </h2>
          <ul className="flex flex-col gap-3">
            {next.map((item) => (
              <li key={item.id}>
                <BookingCard item={item} now={now} />
              </li>
            ))}
          </ul>
          <Link href="/student/bookings" className="self-start font-semibold text-primary hover:underline">
            All my classes →
          </Link>
        </section>
      )}
      <div>
        {/* One yellow button per screen: a class card may show "Join class". */}
        <Button asChild size="lg" variant={next.length > 0 ? "secondary" : "default"}>
          <Link href="/tutors">Find a tutor</Link>
        </Button>
      </div>
    </>
  );
}
