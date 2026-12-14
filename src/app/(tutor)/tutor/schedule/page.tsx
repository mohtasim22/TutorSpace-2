import type { Metadata } from "next";
import Link from "next/link";
import { ScheduleTime, WeekNav, WeekView } from "@/components/schedule/week-view";
import { groupByDay, parseWeek } from "@/lib/week";
import { requireRole } from "@/server/auth/session";
import { tutorWeek } from "@/server/schedule/schedule";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Schedule · TutorSpace" };

// The tutor's week, Saturday to Friday, in Bangladesh time, with how full each room is.
export default async function TutorSchedulePage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  await requireRole("TUTOR");
  const now = await pageNow();
  const start = parseWeek((await searchParams).week, now);
  const days = groupByDay(start, await tutorWeek(start, now));

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-4xl font-extrabold tracking-tight">Schedule</h1>
        <p className="text-muted-foreground">Your classes this week. All times are Bangladesh time.</p>
      </div>
      <WeekNav start={start} base="/tutor/schedule" today={now} />
      <WeekView
        days={days}
        today={now}
        renderItem={(item) => (
          <Link
            href={`/tutor/courses/${item.course.id}`}
            className="flex flex-col gap-1 rounded-lg bg-card p-3 hover:bg-background focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
          >
            <ScheduleTime startsAt={item.startsAt} endsAt={item.endsAt} />
            <span className="font-bold break-words">{item.title}</span>
            <span className="text-sm text-muted-foreground tabular-nums">
              {item.students.length} of {item.capacity} paid
              {item.held > 0 ? ` · ${item.held} held` : ""}
            </span>
            {item.students.length > 0 && (
              <span className="text-sm break-words text-faint">{item.students.join(", ")}</span>
            )}
          </Link>
        )}
      />
    </>
  );
}
