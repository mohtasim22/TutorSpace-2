import Link from "next/link";
import { liveWindow } from "@/lib/live-window";
import { dayLabel, formatClock } from "@/lib/time";

// "When" in the banner's small top line, the way people say it.
export function startsIn(startsAt: Date, endsAt: Date, now: Date): string {
  if (now >= startsAt && now <= endsAt) return "ON NOW";
  if (now > endsAt) return "JUST FINISHED";
  const minutes = Math.ceil((startsAt.getTime() - now.getTime()) / 60_000);
  if (minutes <= 60) return `STARTS IN ${minutes} ${minutes === 1 ? "MINUTE" : "MINUTES"}`;
  return `${dayLabel(startsAt, now).toUpperCase()} AT ${formatClock(startsAt).toUpperCase()}`;
}

// The yellow block at the top of a home page (D1 mockup): the next class, and the way into
// it. This is the page's one yellow action, so its button is dark on yellow.
export function NextClassBanner({
  label,
  item,
  detail,
  now,
  detailsHref,
}: {
  label: string; // "YOUR NEXT CLASS"
  item: { id: string; title: string; startsAt: Date; endsAt: Date };
  detail: string; // "with Mehedi Hasan · 6:00 to 7:00 pm"
  now: Date;
  detailsHref: string;
}) {
  const open = liveWindow(item, now) === "open";
  return (
    <section
      aria-label="Next class"
      className="flex flex-wrap items-center justify-between gap-6 rounded-xl bg-primary p-7 text-primary-foreground"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-sm font-bold tracking-[0.08em]">
          {label} · {startsIn(item.startsAt, item.endsAt, now)}
          {open ? " · THE ROOM IS OPEN" : ""}
        </span>
        <span className="font-heading text-3xl leading-tight font-extrabold break-words">{item.title}</span>
        <span className="font-medium break-words">{detail}</span>
      </div>
      <Link
        href={open ? `/live/${item.id}` : detailsHref}
        className="inline-flex h-13 items-center rounded-lg bg-background px-7 text-[1.0625rem] font-bold text-foreground hover:bg-band focus-visible:ring-3 focus-visible:ring-background/50 focus-visible:outline-none"
      >
        {open ? "Join class" : "Class details"}
      </Link>
    </section>
  );
}
