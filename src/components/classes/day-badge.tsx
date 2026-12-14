import { dayBadge } from "@/lib/time";

// The "FRI / 13" block at the start of a class card (Bangladesh time).
export function DayBadge({ date, muted = false }: { date: Date; muted?: boolean }) {
  const { weekday, day } = dayBadge(date);
  return (
    <span aria-hidden className="flex min-w-12 flex-col items-center leading-none">
      <span className={muted ? "text-xs font-bold text-faint" : "text-xs font-bold text-primary"}>{weekday}</span>
      <span className="mt-1 font-heading text-2xl font-bold tabular-nums">{day}</span>
    </span>
  );
}
