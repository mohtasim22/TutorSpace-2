import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookSeatForm } from "@/components/booking/book-seat-form";
import { CancelBookingForm } from "@/components/booking/cancel-booking-form";
import { PayForm } from "@/components/booking/pay-form";
import { TimeChangedNote } from "@/components/booking/time-changed-note";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { liveWindow, opensAt } from "@/lib/live-window";
import { formatBdt } from "@/lib/money";
import { formatClassTime, formatClock } from "@/lib/time";
import { bookingPanel, type BookingPanel } from "@/server/booking/book";
import { getPublicClass } from "@/server/classes/public";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Class · TutorSpace" };

// After the payment page, the student comes back with ?payment=…; it only picks a message.
const PAYMENT_NOTES: Record<string, string> = {
  paid: "Payment received. Your seat is booked.",
  checking: "Thanks. We're checking your payment with SSLCommerz; your seat shows Booked once it's confirmed.",
  "no-seat": "Your payment arrived after the last seat was taken, so it will be refunded in full.",
  review: "SSLCommerz asked us to check this payment. An admin will confirm your seat or refund you.",
  "not-completed": "The payment wasn't completed. You can try again while your seat is held.",
  unavailable: "The payment page couldn't be opened. Please try again.",
};

export default async function ClassPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const { payment } = await searchParams;
  const note = typeof payment === "string" && Object.hasOwn(PAYMENT_NOTES, payment) ? PAYMENT_NOTES[payment] : null;
  const now = await pageNow();
  const item = await getPublicClass(id, now);
  // Started, archived, unapproved tutor, or no such class: the same "not found".
  if (!item) notFound();
  const panel = await bookingPanel(item, now);

  return (
    <>
      <Link
        href={`/tutors/${item.tutor.id}`}
        className="self-start font-medium text-muted-foreground hover:text-foreground"
      >
        ← {item.tutor.displayName}
      </Link>

      <div className="flex max-w-2xl flex-col gap-2">
        <p className="text-sm text-faint">
          {item.course.title} · {item.course.subject}
        </p>
        <h1 className="text-4xl font-extrabold tracking-tight">{item.title}</h1>
        <p className="text-lg text-muted-foreground tabular-nums">
          {formatClassTime(item.startsAt, item.endsAt)} <span className="text-faint">(Bangladesh time)</span>
        </p>
      </div>

      <dl className="grid max-w-2xl gap-4 rounded-xl bg-card p-5 sm:grid-cols-3">
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-faint">Tutor</dt>
          <dd className="font-bold">{item.tutor.displayName}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-faint">Price per seat</dt>
          <dd className="font-heading text-2xl font-bold tabular-nums">{formatBdt(item.priceBdt)}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-faint">Seats</dt>
          <dd className="tabular-nums">
            {item.seatsLeft === 0 ? (
              <Badge variant="destructive">Full</Badge>
            ) : (
              <span className="font-heading text-2xl font-bold">
                {item.seatsLeft} of {item.capacity} left
              </span>
            )}
          </dd>
        </div>
      </dl>

      {item.description && <p className="max-w-2xl whitespace-pre-line text-muted-foreground">{item.description}</p>}

      <section aria-labelledby="book" className="flex max-w-2xl flex-col gap-3 rounded-xl bg-card p-5">
        <h2 id="book" className="font-heading text-2xl font-bold">
          Book a seat
        </h2>
        {note && <p className="text-muted-foreground">{note}</p>}
        <Booking panel={panel} classId={item.id} priceBdt={item.priceBdt} live={liveWindow(item, now)} opens={opensAt(item.startsAt)} />
      </section>
    </>
  );
}

function Booking({
  panel,
  classId,
  priceBdt,
  live,
  opens,
}: {
  panel: BookingPanel;
  classId: string;
  priceBdt: number;
  live: "before" | "open" | "ended";
  opens: Date;
}) {
  switch (panel.kind) {
    case "signed-out":
      return (
        <>
          <p className="text-muted-foreground">Sign in with a student account to book.</p>
          <Button asChild size="lg" className="self-start">
            <Link href={`/sign-in?next=${encodeURIComponent(`/classes/${classId}`)}`}>Sign in to book</Link>
          </Button>
        </>
      );
    case "not-a-student":
      return <p className="text-muted-foreground">Only student accounts can book a seat.</p>;
    case "confirmed":
      return (
        <>
          <Badge variant="success">Booked</Badge>
          <p className="text-muted-foreground">
            You have a seat in this class.{" "}
            {live === "before" && (
              <>
                It opens at <span className="tabular-nums">{formatClock(opens)}</span>, 15 minutes before the start.
              </>
            )}
          </p>
          {panel.timeChanged && (
            <TimeChangedNote agreedStartsAt={panel.agreedStartsAt} agreedEndsAt={panel.agreedEndsAt} paid />
          )}
          {live === "open" && (
            <Button asChild size="lg" className="self-start">
              <Link href={`/live/${classId}`}>Join class</Link>
            </Button>
          )}
          <CancelBookingForm
            who="student"
            bookingId={panel.bookingId}
            paid
            refund={panel.refundIfCancelled}
            timeChanged={panel.timeChanged}
            amountBdt={panel.priceBdt}
          />
        </>
      );
    case "held":
      return (
        <>
          <Badge variant="warning">Seat held</Badge>
          <p className="text-muted-foreground">
            Your seat is held until <span className="tabular-nums">{formatClock(panel.until)}</span>. If it isn&apos;t
            paid by then, it goes back to other students.
          </p>
          {panel.timeChanged && (
            <TimeChangedNote agreedStartsAt={panel.agreedStartsAt} agreedEndsAt={panel.agreedEndsAt} paid={false} />
          )}
          <PayForm bookingId={panel.bookingId} priceBdt={panel.priceBdt} />
          <CancelBookingForm who="student" bookingId={panel.bookingId} paid={false} />
        </>
      );
    case "full":
      return <p className="text-muted-foreground">Every seat is taken.</p>;
    case "open":
      return <BookSeatForm classId={classId} needsPhone={panel.needsPhone} priceBdt={priceBdt} />;
  }
}
