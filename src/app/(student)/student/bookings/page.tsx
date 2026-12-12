import type { Metadata } from "next";
import Link from "next/link";
import { BookingCard } from "@/components/booking/booking-card";
import { CancelNote } from "@/components/booking/cancel-note";
import { Button } from "@/components/ui/button";
import { listMyBookings } from "@/server/booking/mine";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "My classes · TutorSpace" };

export default async function MyClassesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const now = await pageNow();
  const { cancelled, saved } = await searchParams;
  // listMyBookings checks the student role itself.
  const { upcoming, other } = await listMyBookings(now);

  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">My classes</h1>
      <CancelNote value={cancelled} />
      {saved === "review" && (
        <p role="status" className="font-semibold text-success">
          Thanks! Your review is saved.
        </p>
      )}

      <section aria-labelledby="upcoming" className="flex max-w-2xl flex-col gap-3">
        <h2 id="upcoming" className="font-heading text-2xl font-bold">
          Upcoming
        </h2>
        {upcoming.length === 0 ? (
          <div className="flex flex-col items-start gap-3 rounded-xl bg-card p-5">
            <p className="text-muted-foreground">No upcoming classes yet.</p>
            <Button asChild size="lg">
              <Link href="/tutors">Find a tutor</Link>
            </Button>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {upcoming.map((item) => (
              <li key={item.id}>
                <BookingCard item={item} now={now} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {other.length > 0 && (
        <section aria-labelledby="past" className="flex max-w-2xl flex-col gap-3">
          <h2 id="past" className="font-heading text-2xl font-bold">
            Past and other
          </h2>
          <ul className="flex flex-col gap-3">
            {other.map((item) => (
              <li key={item.id}>
                <BookingCard item={item} now={now} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
