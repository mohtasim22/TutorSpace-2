import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { dayLabel, formatClock } from "@/lib/time";
import { requireRole } from "@/server/auth/session";
import { listMyCourseSpaces } from "@/server/student/courses";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "My courses · TutorSpace" };

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

// Every course the student has paid for a class in, each a door into its course space:
// PDF notes, AI summaries and practice quizzes, homework and announcements.
export default async function MyCoursesPage() {
  await requireRole("STUDENT");
  const now = await pageNow();
  const courses = await listMyCourseSpaces(now);

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-4xl font-extrabold tracking-tight">My courses</h1>
        <p className="text-muted-foreground">
          Notes, practice quizzes and homework for every course you have a paid class in.
        </p>
      </div>

      {courses.length === 0 ? (
        <Empty className="bg-card">
          <EmptyHeader>
            <EmptyTitle className="text-xl font-bold">No courses yet</EmptyTitle>
            <EmptyDescription className="text-base">
              Once you pay for a class, its course shows here with the tutor&apos;s notes and homework.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild size="lg">
              <Link href="/classes">Browse classes</Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {courses.map((course) => (
            <li key={course.id}>
              <Link
                href={`/courses/${course.id}`}
                className="flex h-full flex-col gap-3 rounded-xl bg-card p-6 hover:bg-raised focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
              >
                <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-primary">
                  {course.subject}
                  {course.status !== "ACTIVE" && <Badge variant="secondary">Closed</Badge>}
                </span>
                <span className="font-heading text-2xl leading-tight font-bold break-words">{course.title}</span>
                <span className="text-muted-foreground">with {course.tutor.displayName}</span>
                <span className="flex flex-wrap gap-2 text-sm">
                  <span className="rounded-md bg-band px-2.5 py-1">{plural(course.notes, "PDF note", "PDF notes")}</span>
                  <span className="rounded-md bg-band px-2.5 py-1">{plural(course.quizzes, "class quiz", "class quizzes")}</span>
                  <span className="rounded-md bg-band px-2.5 py-1">{plural(course.homework, "homework", "homework")}</span>
                </span>
                <span className="mt-auto text-sm tabular-nums text-faint">
                  {course.nextClass
                    ? `Next class: ${dayLabel(course.nextClass.startsAt, now)}, ${formatClock(course.nextClass.startsAt)}`
                    : "No upcoming class booked"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
