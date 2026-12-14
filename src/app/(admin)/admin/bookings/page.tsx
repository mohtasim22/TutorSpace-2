import type { Metadata } from "next";
import Link from "next/link";
import { FilterTabs, SearchBox } from "@/components/admin/filters";
import { Badge } from "@/components/ui/badge";
import type { BookingStatus, PaymentStatus, RefundStatus } from "@/generated/prisma/enums";
import { formatBdt } from "@/lib/money";
import { formatClock, formatDay } from "@/lib/time";
import { BOOKING_STATUSES, BOOKINGS_LIMIT, listBookingsForAdmin, readBookingFilters } from "@/server/admin/bookings";
import { requireRole } from "@/server/auth/session";

export const metadata: Metadata = { title: "Bookings · TutorSpace" };

const STATUS: Record<BookingStatus, { label: string; variant: "success" | "warning" | "secondary" | "destructive" }> = {
  CONFIRMED: { label: "Paid", variant: "success" },
  HELD: { label: "Seat held", variant: "warning" },
  COMPLETED: { label: "Completed", variant: "secondary" },
  CANCELLED: { label: "Cancelled", variant: "destructive" },
  EXPIRED: { label: "Expired", variant: "secondary" },
};

const REFUND: Record<RefundStatus, string> = {
  REQUESTING: "Refund starting",
  PROCESSING: "Refund processing",
  REFUNDED: "Refunded",
  FAILED: "Refund refused",
  NEEDS_REVIEW: "Refund unclear",
};

const PAYMENT: Partial<Record<PaymentStatus, string>> = {
  STARTED: "Payment page opened",
  PAID_NO_SEAT: "Paid, no seat",
  RISKY: "Marked risky",
};

// Every booking, newest first: who, which class, where it stands and its last payment.
// Open one to go to its class, where an admin can cancel (always with a refund).
export default async function AdminBookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  await requireRole("ADMIN");
  const filters = readBookingFilters(await searchParams);
  const bookings = await listBookingsForAdmin(filters);
  const href = (status: string | null) => {
    const params = new URLSearchParams();
    if (filters.q) params.set("q", filters.q);
    if (status) params.set("status", status);
    const query = params.toString();
    return `/admin/bookings${query ? `?${query}` : ""}`;
  };

  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">Bookings</h1>
      <SearchBox
        action="/admin/bookings"
        q={filters.q}
        label="Student name or class title"
        keep={filters.status ? { status: filters.status } : undefined}
      />
      <FilterTabs
        label="Filter by status"
        tabs={[null, ...BOOKING_STATUSES].map((status) => ({
          href: href(status),
          label: status ? STATUS[status].label : "All",
          current: filters.status === status,
        }))}
      />
      {bookings.length === 0 ? (
        <p className="rounded-xl bg-card p-5 text-muted-foreground">No bookings match.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {bookings.map((booking) => {
            const payment = booking.payments[0];
            const paymentNote = payment?.refundStatus ? REFUND[payment.refundStatus] : payment ? PAYMENT[payment.status] : undefined;
            return (
              <li key={booking.id}>
                <Link
                  href={`/admin/classes/${booking.class.id}`}
                  className="flex flex-col gap-1 rounded-xl bg-card p-5 hover:bg-raised focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-bold break-words">{booking.student.name}</span>
                    <Badge variant={STATUS[booking.status].variant}>{STATUS[booking.status].label}</Badge>
                    {paymentNote && <Badge variant="warning">{paymentNote}</Badge>}
                  </span>
                  <span className="break-words">{booking.class.title}</span>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {formatDay(booking.class.startsAt)}, {formatClock(booking.class.startsAt)} · {formatBdt(booking.priceBdt)}
                  </span>
                  <span className="text-sm text-faint tabular-nums">Booked {formatDay(booking.createdAt)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {bookings.length === BOOKINGS_LIMIT && (
        <p className="text-sm text-faint">Showing the newest {BOOKINGS_LIMIT}. Search to find others.</p>
      )}
    </>
  );
}
