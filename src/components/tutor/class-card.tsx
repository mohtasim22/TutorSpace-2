import Link from "next/link";
import { formatBdt } from "@/lib/money";
import { formatClassTime } from "@/lib/time";

type ClassSummary = { id: string; title: string; startsAt: Date; endsAt: Date; capacity: number; priceBdt: number };

// One class in a list. With `href` the whole card is a link (to edit it, or to its public page).
// `children` adds lines at the bottom (the tutor's list shows who has booked).
export function ClassCard({ item, href, children }: { item: ClassSummary; href?: string; children?: React.ReactNode }) {
  const body = (
    <>
      <span className="font-bold">{item.title}</span>
      <span className="text-muted-foreground tabular-nums">{formatClassTime(item.startsAt, item.endsAt)}</span>
      <span className="text-sm text-faint tabular-nums">
        {item.capacity === 1 ? "1 seat (one-to-one)" : `${item.capacity} seats`} · {formatBdt(item.priceBdt)} per seat
      </span>
      {children}
    </>
  );
  if (!href) return <div className="flex flex-col gap-1 rounded-xl bg-card p-5">{body}</div>;
  return (
    <Link
      href={href}
      className="flex flex-col gap-1 rounded-xl bg-card p-5 hover:bg-raised focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
    >
      {body}
    </Link>
  );
}
