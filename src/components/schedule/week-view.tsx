import Link from "next/link";
import { dayBadge, dhakaDayStart, formatClock, formatDay } from "@/lib/time";
import { weekParam } from "@/lib/week";

export type WeekDay<T> = { day: Date; items: T[] };

// Previous / this / next week links, and the week's dates.
export function WeekNav({ start, base, today }: { start: Date; base: string; today: Date }) {
  const prev = new Date(start.getTime() - 7 * 86_400_000);
  const next = new Date(start.getTime() + 7 * 86_400_000);
  const end = new Date(start.getTime() + 6 * 86_400_000);
  const thisWeek = weekParam(today) === weekParam(start);
  const link = "inline-flex min-h-11 items-center rounded-md bg-card px-4 font-semibold hover:bg-raised";
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="mr-auto font-heading text-xl font-bold tabular-nums">
        {formatDay(start)} – {formatDay(end)}
      </span>
      <Link href={`${base}?week=${weekParam(prev)}`} className={link}>
        ← Previous
      </Link>
      {!thisWeek && (
        <Link href={base} className={link}>
          This week
        </Link>
      )}
      <Link href={`${base}?week=${weekParam(next)}`} className={link}>
        Next →
      </Link>
    </div>
  );
}

// Seven days side by side on a wide screen, one under another on a phone. Each item is drawn
// by the page (renderItem), so students and tutors can show different things.
export function WeekView<T extends { id: string; startsAt: Date }>({
  days,
  today,
  renderItem,
}: {
  days: WeekDay<T>[];
  today: Date;
  renderItem: (item: T) => React.ReactNode;
}) {
  const todayStart = dhakaDayStart(today).getTime();
  return (
    <ol className="grid gap-3 lg:grid-cols-7">
      {days.map(({ day, items }) => {
        const { weekday, day: date } = dayBadge(day);
        const isToday = day.getTime() === todayStart;
        return (
          <li
            key={day.toISOString()}
            className={isToday ? "flex flex-col gap-2 rounded-xl bg-raised p-3" : "flex flex-col gap-2 rounded-xl bg-band p-3"}
          >
            <span className="flex items-baseline gap-2 lg:flex-col lg:gap-0">
              <span className="text-xs font-bold text-primary">{weekday}</span>
              <span className="font-heading text-2xl font-bold tabular-nums">{date}</span>
              {isToday && <span className="text-xs font-semibold text-muted-foreground">Today</span>}
            </span>
            {items.length === 0 ? (
              <span className="text-sm text-faint">No classes</span>
            ) : (
              <ul className="flex flex-col gap-2">
                {items.map((item) => (
                  <li key={item.id}>{renderItem(item)}</li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ol>
  );
}

// The start and end time on a schedule card (each time kept on one line).
export function ScheduleTime({ startsAt, endsAt }: { startsAt: Date; endsAt: Date }) {
  return (
    <span className="text-sm font-semibold tabular-nums">
      <span className="whitespace-nowrap">{formatClock(startsAt)}</span> –{" "}
      <span className="whitespace-nowrap">{formatClock(endsAt)}</span>
    </span>
  );
}
