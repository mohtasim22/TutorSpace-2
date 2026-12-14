import type { Metadata } from "next";
import Link from "next/link";
import { DayBadge } from "@/components/classes/day-badge";
import { NextClassBanner } from "@/components/dashboard/next-class-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { formatBdt } from "@/lib/money";
import { addDays, dayLabel, formatClock, greeting } from "@/lib/time";
import { requireRole } from "@/server/auth/session";
import { listMyBookings } from "@/server/booking/mine";
import { listMyHomework } from "@/server/homework/homework";
import { recentNotes } from "@/server/student/courses";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Home · TutorSpace" };

// The student's home (D1 mockup): the next class in yellow, a seat being paid for, this
// week's classes, and what to do (homework due, new notes).
export default async function StudentHomePage() {
  // The layout checks too, but a layout is not re-run when you move between
  // pages, so every page checks for itself.
  const user = await requireRole("STUDENT");
  const now = await pageNow();
  const [{ upcoming }, homework, notes] = await Promise.all([listMyBookings(now), listMyHomework(now), recentNotes(now)]);

  const next = upcoming.find((b) => b.state === "booked") ?? null;
  const held = upcoming.filter((b) => b.state === "held");
  const week = upcoming.filter((b) => b.id !== next?.id && b.class.startsAt < addDays(now, 7));
  const due = homework.filter((h) => h.state === "to-do").slice(0, 4);
  const nothingToDo = due.length === 0 && notes.length === 0;

  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">
        {greeting(now)}, {user.name.split(" ")[0]}.
      </h1>

      {next && (
        <NextClassBanner
          label="YOUR NEXT CLASS"
          item={next.class}
          detail={`with ${next.class.tutor.displayName} · ${formatClock(next.class.startsAt)} to ${formatClock(next.class.endsAt)}`}
          now={now}
          detailsHref="/student/bookings"
        />
      )}

      {held.map((b) => (
        <section
          key={b.id}
          aria-label="Seat held"
          className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-card px-6 py-5"
        >
          <span className="flex flex-col">
            <span className="font-bold break-words">Seat held: {b.class.title}</span>
            <span className="text-muted-foreground">
              Pay {formatBdt(b.priceBdt)} before{" "}
              <span className="font-semibold text-warning tabular-nums">{formatClock(b.holdExpiresAt)}</span>, or the seat
              goes back.
            </span>
          </span>
          <Button asChild variant="secondary">
            <Link href={`/classes/${b.class.id}`}>Finish payment</Link>
          </Button>
        </section>
      ))}

      {upcoming.length === 0 && (
        <Empty className="bg-card">
          <EmptyHeader>
            <EmptyTitle className="text-xl font-bold">No classes yet</EmptyTitle>
            <EmptyDescription className="text-base">
              Classes you book will show here, with a Join button that opens 15 minutes before the start.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      <div className="flex flex-wrap gap-6">
        <section aria-labelledby="week" className="flex min-w-0 flex-[3_1_28rem] flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="week" className="font-heading text-2xl font-bold">
              {next ? "Also this week" : "This week"}
            </h2>
            <Link href="/student/schedule" className="font-semibold text-primary hover:underline">
              Schedule →
            </Link>
          </div>
          {week.length === 0 ? (
            <p className="rounded-xl bg-card p-5 text-muted-foreground">Nothing else booked in the next 7 days.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {week.map((b) => (
                <li key={b.id}>
                  <Link
                    href={`/classes/${b.class.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card px-5 py-4 hover:bg-raised"
                  >
                    <span className="flex min-w-0 items-center gap-4">
                      <DayBadge date={b.class.startsAt} />
                      <span className="flex min-w-0 flex-col">
                        <span className="font-bold break-words">{b.class.title}</span>
                        <span className="text-sm text-muted-foreground tabular-nums">
                          {b.class.tutor.displayName} · {dayLabel(b.class.startsAt, now)}, {formatClock(b.class.startsAt)}
                        </span>
                      </span>
                    </span>
                    {b.state === "held" ? <Badge variant="warning">Seat held</Badge> : <Badge variant="success">Paid</Badge>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="todo" className="flex min-w-0 flex-[2_1_18rem] flex-col gap-3">
          <h2 id="todo" className="font-heading text-2xl font-bold">
            To do
          </h2>
          {nothingToDo ? (
            <p className="rounded-xl bg-card p-5 text-muted-foreground">Nothing waiting. Homework and new notes show here.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {due.map((h) => (
                <li key={h.id}>
                  <Link
                    href={`/courses/${h.course.id}/homework/${h.id}`}
                    className="flex flex-col rounded-xl bg-card px-5 py-4 hover:bg-raised"
                  >
                    <span className="font-bold break-words">{h.title}</span>
                    <span className="text-sm text-warning tabular-nums">
                      Due {dayLabel(h.dueAt, now)}, {formatClock(h.dueAt)}
                    </span>
                    <span className="text-sm text-faint">{h.course.title}</span>
                  </Link>
                </li>
              ))}
              {notes.map((n) => (
                <li key={n.id}>
                  <Link
                    href={`/courses/${n.courseId}/materials/${n.id}`}
                    className="flex flex-col rounded-xl bg-card px-5 py-4 hover:bg-raised"
                  >
                    <span className="font-bold break-words">{n.title}</span>
                    <span className="text-sm text-muted-foreground">New notes in {n.course.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link href="/student/courses" className="font-semibold text-primary hover:underline">
            My courses →
          </Link>
        </section>
      </div>

      <div>
        {/* One yellow action per screen: with a next class, the banner has it. */}
        <Button asChild size="lg" variant={next ? "secondary" : "default"}>
          <Link href="/classes">Browse classes</Link>
        </Button>
      </div>
    </>
  );
}
