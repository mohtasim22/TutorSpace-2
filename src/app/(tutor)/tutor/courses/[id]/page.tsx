import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { setCourseArchivedAction } from "@/app/(tutor)/tutor/courses/actions";
import { ClassCard } from "@/components/tutor/class-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireRole } from "@/server/auth/session";
import { listCourseClasses } from "@/server/classes/classes";
import { hasStarted } from "@/server/classes/rules";
import { getMyCourse } from "@/server/courses/courses";
import { getMyTutorProfile } from "@/server/tutors/profile";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Course · TutorSpace" };

const SAVED: Record<string, string> = {
  "1": "Course saved.",
  class: "Class saved.",
  deleted: "Class deleted.",
};

export default async function TutorCoursePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  await requireRole("TUTOR");
  const { id } = await params;
  const now = await pageNow();
  const [course, profile, classes] = await Promise.all([
    getMyCourse(id),
    getMyTutorProfile(),
    listCourseClasses(id, now),
  ]);
  if (!course) notFound();
  const { saved } = await searchParams;
  const approved = profile?.status === "APPROVED";
  const archived = course.status === "ARCHIVED";
  const upcoming = classes.filter((c) => !hasStarted(c.startsAt, now));
  const started = classes.filter((c) => hasStarted(c.startsAt, now)).reverse(); // most recent first

  return (
    <>
      <Link href="/tutor/courses" className="self-start font-medium text-muted-foreground hover:text-foreground">
        ← All courses
      </Link>
      {saved && SAVED[saved] && (
        <p role="status" className="font-semibold text-success">
          {SAVED[saved]}
        </p>
      )}
      <div className="flex flex-col gap-2">
        {archived && <Badge variant="secondary">Archived</Badge>}
        <h1 className="text-4xl font-extrabold tracking-tight">{course.title}</h1>
        <p className="text-lg text-muted-foreground">{course.subject}</p>
      </div>
      <p className="max-w-2xl rounded-xl bg-card p-5 whitespace-pre-line">{course.description}</p>
      {archived && (
        <p className="max-w-2xl text-muted-foreground">
          Archived courses are hidden from students and can&apos;t get new classes. Restore it to edit it.
        </p>
      )}

      {approved && (
        <div className="flex flex-wrap gap-3">
          {!archived && (
            <>
              <Button asChild size="lg">
                <Link href={`/tutor/courses/${course.id}/classes/new`}>New class</Link>
              </Button>
              <Button asChild size="lg" variant="secondary">
                <Link href={`/tutor/courses/${course.id}/edit`}>Edit course</Link>
              </Button>
            </>
          )}
          <form action={setCourseArchivedAction}>
            <input type="hidden" name="courseId" value={course.id} />
            <input type="hidden" name="archived" value={archived ? "false" : "true"} />
            <Button type="submit" size="lg" variant={archived ? "default" : "secondary"}>
              {archived ? "Restore course" : "Archive course"}
            </Button>
          </form>
        </div>
      )}

      <section aria-labelledby="upcoming" className="flex max-w-2xl flex-col gap-3">
        <h2 id="upcoming" className="font-heading text-2xl font-bold">
          Upcoming classes
        </h2>
        {upcoming.length === 0 ? (
          <p className="rounded-xl bg-card p-5 text-muted-foreground">No upcoming classes.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {upcoming.map((item) => (
              <li key={item.id}>
                <ClassCard item={item} href={approved ? `/tutor/classes/${item.id}/edit` : undefined}>
                  <Booked students={item.students} held={item.seatsHeld} capacity={item.capacity} />
                </ClassCard>
              </li>
            ))}
          </ul>
        )}
      </section>

      {started.length > 0 && (
        <section aria-labelledby="started" className="flex max-w-2xl flex-col gap-3">
          <h2 id="started" className="font-heading text-2xl font-bold">
            Started or finished
          </h2>
          <p className="text-muted-foreground">A class locks when it starts, so these can no longer change.</p>
          <ul className="flex flex-col gap-3">
            {started.map((item) => (
              <li key={item.id}>
                <ClassCard item={item}>
                  <Booked students={item.students} held={0} capacity={item.capacity} />
                </ClassCard>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
// Who has booked a class: the paid students by name, and seats held by someone paying now.
function Booked({ students, held, capacity }: { students: string[]; held: number; capacity: number }) {
  const taken = students.length + held;
  return (
    <span className="text-sm">
      <span className="font-semibold tabular-nums">
        {taken} of {capacity} taken
      </span>
      {held > 0 && <span className="text-faint"> ({held} being paid for)</span>}
      {students.length > 0 && <span className="text-muted-foreground"> · {students.join(", ")}</span>}
    </span>
  );
}
