import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { formatBdt } from "@/lib/money";
import { formatClassTime, formatClock } from "@/lib/time";
import type { BookingState } from "@/server/booking/mine";

type Item = {
  state: BookingState;
  holdExpiresAt: Date;
  priceBdt: number;
  class: {
    id: string;
    title: string;
    startsAt: Date;
    endsAt: Date;
    course: { title: string };
    tutor: { displayName: string };
  };
};

const BADGE: Record<BookingState, { label: string; variant: "success" | "warning" | "secondary" | "destructive" }> = {
  booked: { label: "Booked", variant: "success" },
  held: { label: "Seat held", variant: "warning" },
  finished: { label: "Finished", variant: "secondary" },
  expired: { label: "Hold expired", variant: "secondary" },
  cancelled: { label: "Cancelled", variant: "secondary" },
  "refund-due": { label: "Refund due", variant: "warning" },
  "in-review": { label: "Payment being checked", variant: "warning" },
};

// One booking on "My classes". Upcoming ones link to their class page (to pay, or to see it).
export function BookingCard({ item, now }: { item: Item; now: Date }) {
  const badge = BADGE[item.state];
  const body = (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={badge.variant}>{badge.label}</Badge>
        <span className="font-bold">{item.class.title}</span>
      </div>
      <span className="text-muted-foreground tabular-nums">{formatClassTime(item.class.startsAt, item.class.endsAt)}</span>
      <span className="text-sm text-faint">
        {item.class.course.title} · {item.class.tutor.displayName} ·{" "}
        <span className="tabular-nums">{formatBdt(item.priceBdt)}</span>
      </span>
      {item.state === "held" && (
        <span className="font-semibold text-primary">
          Held until <span className="tabular-nums">{formatClock(item.holdExpiresAt)}</span> · Pay now →
        </span>
      )}
      {item.state === "refund-due" && (
        <span className="text-muted-foreground">Your payment came after the seat was gone; it will be refunded in full.</span>
      )}
    </>
  );
  const open = item.class.startsAt > now && (item.state === "booked" || item.state === "held");
  if (!open) return <div className="flex flex-col gap-1 rounded-xl bg-card p-5">{body}</div>;
  return (
    <Link
      href={`/classes/${item.class.id}`}
      className="flex flex-col gap-1 rounded-xl bg-card p-5 hover:bg-raised focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
    >
      {body}
    </Link>
  );
}
