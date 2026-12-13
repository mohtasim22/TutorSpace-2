import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CancelBookingForm } from "@/components/booking/cancel-booking-form";
import { CancelNote } from "@/components/booking/cancel-note";
import { Badge } from "@/components/ui/badge";
import { formatBdt } from "@/lib/money";
import { formatClassTime } from "@/lib/time";
import { getClassForAdmin } from "@/server/admin/courses";
import { hasStarted } from "@/server/classes/rules";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Class · TutorSpace" };

const STATUS: Record<string, { label: string; variant: "success" | "warning" | "secondary" | "destructive" }> = {
  CONFIRMED: { label: "Paid", variant: "success" },
  HELD: { label: "Seat held", variant: "warning" },
  COMPLETED: { label: "Attended", variant: "secondary" },
  CANCELLED: { label: "Cancelled", variant: "destructive" },
};
const REFUND: Record<string, string> = {
  REQUESTING: "Refund being asked",
  FAILED: "Refund failed",
  PROCESSING: "Refund processing",
  REFUNDED: "Refunded",
  NEEDS_REVIEW: "Refund needs checking",
};

// One class's bookings for the admin. Before the class starts, any booking can be cancelled;
// an admin's cancel always gives a paid student a full refund (cancelBooking, the one way to
// cancel, which runs under the class lock and refunds at SSLCommerz first).
export default async function AdminClassPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ cancelled?: string }>;
}) {
  const { id } = await params;
  const now = await pageNow();
  const item = await getClassForAdmin(id);
  if (!item) notFound();
  const { cancelled } = await searchParams;
  const open = !hasStarted(item.startsAt, now);

  return (
    <>
      <Link href={`/admin/courses/${item.course.id}`} className="self-start font-medium text-muted-foreground hover:text-foreground">
        ← {item.course.title}
      </Link>
      <CancelNote value={cancelled} />
      <div className="flex flex-col gap-2">
        <h1 className="text-4xl font-extrabold tracking-tight break-words">{item.title}</h1>
        <p className="text-muted-foreground tabular-nums">
          {item.tutor.displayName} · {formatClassTime(item.startsAt, item.endsAt)}
        </p>
        {!open && <p className="text-sm text-faint">This class has started, so its bookings can&apos;t be cancelled.</p>}
      </div>
      <section aria-labelledby="bookings-h" className="flex max-w-3xl flex-col gap-3">
        <h2 id="bookings-h" className="font-heading text-2xl font-bold">
          Bookings
        </h2>
        {item.bookings.length === 0 ? (
          <p className="rounded-xl bg-band p-5 text-muted-foreground">Nobody has booked this class.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {item.bookings.map((booking) => {
              const refund = booking.payments[0]?.refundStatus;
              const active = booking.status === "HELD" || booking.status === "CONFIRMED";
              return (
                <li key={booking.id} className="flex flex-col gap-2 rounded-xl bg-card p-5">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">{booking.student.name}</span>
                    <Badge variant={STATUS[booking.status]?.variant ?? "secondary"}>{STATUS[booking.status]?.label ?? booking.status}</Badge>
                    {refund && <Badge variant="secondary">{REFUND[refund]}</Badge>}
                  </span>
                  <span className="text-sm text-faint tabular-nums">{formatBdt(booking.priceBdt)}</span>
                  {open && active && (
                    <CancelBookingForm
                      who="admin"
                      bookingId={booking.id}
                      studentName={booking.student.name}
                      amountBdt={booking.priceBdt}
                      paid={booking.status === "CONFIRMED"}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
