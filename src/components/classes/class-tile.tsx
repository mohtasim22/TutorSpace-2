import Link from "next/link";
import { DayBadge } from "@/components/classes/day-badge";
import { SeatsBadge } from "@/components/classes/seats-badge";
import { formatBdt } from "@/lib/money";
import { formatClassTime } from "@/lib/time";

type Item = {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  priceBdt: number;
  seatsLeft: number;
  course: { title: string; subject: string };
  tutor: { displayName: string };
};

// One class in Browse classes: the day, what and who, when, seats and price. The whole card
// opens the class's page, where the student books.
export function ClassTile({ item }: { item: Item }) {
  const full = item.seatsLeft <= 0;
  return (
    <Link
      href={`/classes/${item.id}`}
      className="flex h-full gap-4 rounded-xl bg-card p-5 hover:bg-raised focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
    >
      <DayBadge date={item.startsAt} muted={full} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className={full ? "font-bold break-words text-faint" : "font-bold break-words"}>{item.title}</span>
        <span className="text-sm break-words text-muted-foreground">
          {item.course.subject} · {item.tutor.displayName}
        </span>
        <span className="text-sm text-muted-foreground tabular-nums">{formatClassTime(item.startsAt, item.endsAt)}</span>
        <span className="mt-2 flex flex-wrap items-center gap-2">
          <SeatsBadge left={item.seatsLeft} />
          <span className="text-sm font-semibold tabular-nums">{formatBdt(item.priceBdt)}</span>
        </span>
      </span>
    </Link>
  );
}
