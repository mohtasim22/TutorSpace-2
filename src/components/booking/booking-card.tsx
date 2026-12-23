import Link from "next/link";
import { CancelBookingForm } from "@/components/booking/cancel-booking-form";
import { TimeChangedNote } from "@/components/booking/time-changed-note";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { liveWindow, opensAt } from "@/lib/live-window";
import { formatBdt } from "@/lib/money";
import { formatClassTime, formatClock } from "@/lib/time";
import type { BookingState } from "@/server/booking/mine";

type Item = {
  id: string;
  state: BookingState;
  holdExpiresAt: Date;
  priceBdt: number;
  canCancel: boolean;
  review: { rating: number } | null;
  timeChanged: boolean;
  agreedStartsAt: Date;
  agreedEndsAt: Date;
  refundIfCancelled: boolean;
  refundBdt: number | null;
  class: {
    id: string;
    title: string;
    startsAt: Date;
    endsAt: Date;
    course: { id: string; title: string };
    tutor: { displayName: string };
  };
};

const BADGE: Record<BookingState, { label: string; variant: "success" | "warning" | "secondary" | "destructive" }> = {
  booked: { label: "Booked", variant: "success" },
  held: { label: "Seat held", variant: "warning" },
  finished: { label: "Finished", variant: "secondary" },
  expired: { label: "Hold expired", variant: "secondary" },
  cancelled: { label: "Cancelled", variant: "destructive" },
  "refund-due": { label: "Refund due", variant: "warning" },
  "refund-processing": { label: "Refund processing", variant: "secondary" },
  refunded: { label: "Refunded", variant: "success" },
  "refund-review": { label: "Refund being checked", variant: "warning" },
  "in-review": { label: "Payment being checked", variant: "warning" },
};

// What the money is doing, in one line, for the refund states.
function refundLine(state: BookingState, amount: string): string | null {
  switch (state) {
    case "refund-due":
      return `Your payment came after the seat was gone; ${amount} will be refunded in full.`;
    case "refund-processing":
      return `SSLCommerz is returning ${amount} to the card or wallet you paid with.`;
    case "refunded":
      return `${amount} was returned to the card or wallet you paid with.`;
    case "refund-review":
      return `An admin is checking your refund of ${amount} with SSLCommerz.`;
    case "in-review":
      return "SSLCommerz asked us to check this payment. An admin will confirm your seat or refund you.";
    default:
      return null;
  }
}

// One booking on "My classes". Upcoming ones link to their class page and can be cancelled.
export function BookingCard({ item, now }: { item: Item; now: Date }) {
  const badge = BADGE[item.state];
  const open = item.class.startsAt > now && (item.state === "booked" || item.state === "held");
  const refund = refundLine(item.state, formatBdt(item.refundBdt ?? item.priceBdt));
  // A paid seat: the Join button shows from 15 minutes before the start to 15 minutes after the
  // end (the live class page checks again on the server).
  const paid = item.state === "booked" || item.state === "finished";
  const window = paid ? liveWindow(item.class, now) : null;
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-card p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={badge.variant}>{badge.label}</Badge>
        {open ? (
          <Link href={`/classes/${item.class.id}`} className="font-bold underline-offset-4 hover:underline">
            {item.class.title}
          </Link>
        ) : (
          <span className="font-bold">{item.class.title}</span>
        )}
      </div>
      <span className="text-muted-foreground tabular-nums">{formatClassTime(item.class.startsAt, item.class.endsAt)}</span>
      <span className="text-sm text-faint">
        {item.class.course.title} · {item.class.tutor.displayName} ·{" "}
        <span className="tabular-nums">{formatBdt(item.priceBdt)}</span>
      </span>
      {item.timeChanged && (
        <TimeChangedNote agreedStartsAt={item.agreedStartsAt} agreedEndsAt={item.agreedEndsAt} paid={item.state === "booked"} />
      )}
      {item.state === "held" && (
        <Link href={`/classes/${item.class.id}`} className="font-semibold text-primary underline-offset-4 hover:underline">
          Held until <span className="tabular-nums">{formatClock(item.holdExpiresAt)}</span> · Pay now →
        </Link>
      )}
      {refund && <span className="text-muted-foreground">{refund}</span>}
      {window === "open" && (
        <Button asChild size="lg" className="mt-2 self-start">
          <Link href={`/live/${item.class.id}`}>Join class</Link>
        </Button>
      )}
      {window === "before" && item.state === "booked" && (
        <span className="text-sm text-muted-foreground">
          The class opens at <span className="tabular-nums">{formatClock(opensAt(item.class.startsAt))}</span>, 15
          minutes before the start.
        </span>
      )}
      {paid && (
        <Link
          href={`/courses/${item.class.course.id}`}
          className="self-start text-sm font-semibold text-primary underline-offset-4 hover:underline"
        >
          Course space: notes and homework →
        </Link>
      )}
      {item.state === "finished" &&
        (item.review ? (
          <span className="text-sm text-muted-foreground">
            You rated it <span aria-hidden>{"★".repeat(item.review.rating)}</span>
            <span className="sr-only">{item.review.rating} out of 5</span> ·{" "}
            <Link
              href={`/student/bookings/${item.id}/review`}
              className="font-semibold text-primary underline-offset-4 hover:underline"
            >
              Change
            </Link>
          </span>
        ) : (
          <Button asChild variant="soft" size="sm" className="mt-2 self-start">
            <Link href={`/student/bookings/${item.id}/review`}>Rate this class</Link>
          </Button>
        ))}
      {item.canCancel && (
        <div className="mt-2">
          {item.state === "held" ? (
            <CancelBookingForm who="student" bookingId={item.id} paid={false} />
          ) : (
            <CancelBookingForm
              who="student"
              bookingId={item.id}
              paid
              refund={item.refundIfCancelled}
              timeChanged={item.timeChanged}
              amountBdt={item.priceBdt}
            />
          )}
        </div>
      )}
    </div>
  );
}
