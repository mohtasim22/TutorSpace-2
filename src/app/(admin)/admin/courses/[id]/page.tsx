import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { setCourseStatusAction } from "@/app/(admin)/admin/actions";
import { ConfirmAction } from "@/components/admin/confirm-action";
import { Badge } from "@/components/ui/badge";
import { formatClassTime } from "@/lib/time";
import { getCourseForAdmin } from "@/server/admin/courses";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Course · TutorSpace" };

// One course for the admin: its classes and seats, archive or restore, and the course space.
export default async function AdminCoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const now = await pageNow();
  const page = await getCourseForAdmin(id, now);
  if (!page) notFound();
  const { course } = page;
  const archived = course.status === "ARCHIVED";

  return (
    <>
      <Link href="/admin/courses" className="self-start font-medium text-muted-foreground hover:text-foreground">
        ← Courses
      </Link>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          {archived ? <Badge variant="secondary">Archived</Badge> : <Badge variant="success">Active</Badge>}
          {course.tutor.user.status === "SUSPENDED" && <Badge variant="destructive">Tutor suspended</Badge>}
        </div>
        <h1 className="text-4xl font-extrabold tracking-tight break-words">{course.title}</h1>
        <p className="text-muted-foreground">
          <Link href={`/admin/users/${course.tutor.user.id}`} className="text-primary underline-offset-4 hover:underline">
            {course.tutor.displayName}
          </Link>{" "}
          · {course.subject} ·{" "}
          <Link href={`/courses/${course.id}`} className="text-primary underline-offset-4 hover:underline">
            Course space
          </Link>
        </p>
      </div>
      <ConfirmAction
        action={setCourseStatusAction}
        fields={{ courseId: course.id, status: archived ? "ACTIVE" : "ARCHIVED" }}
        label={archived ? "Restore course" : "Archive course"}
        question={
          archived
            ? "Restore this course? Students can find it and book its classes again."
            : "Archive this course? It leaves Find a tutor and takes no new classes. Bookings already made stay; cancel them on each class's page if needed."
        }
        confirmLabel={archived ? "Yes, restore" : "Yes, archive"}
      />
      <ClassList heading="Classes to come" empty="No classes to come." classes={page.upcoming} />
      <ClassList heading="Recent classes" empty="No classes yet." classes={page.past} />
    </>
  );
}

function ClassList({
  heading,
  empty,
  classes,
}: {
  heading: string;
  empty: string;
  classes: { id: string; title: string; startsAt: Date; endsAt: Date; capacity: number; taken: number }[];
}) {
  return (
    <section className="flex max-w-3xl flex-col gap-3">
      <h2 className="font-heading text-2xl font-bold">{heading}</h2>
      {classes.length === 0 ? (
        <p className="rounded-xl bg-band p-5 text-muted-foreground">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {classes.map((item) => (
            <li key={item.id}>
              <Link
                href={`/admin/classes/${item.id}`}
                className="flex flex-col gap-1 rounded-xl bg-card p-5 hover:bg-raised focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
              >
                <span className="font-bold">{item.title}</span>
                <span className="text-muted-foreground tabular-nums">{formatClassTime(item.startsAt, item.endsAt)}</span>
                <span className="text-sm text-faint tabular-nums">
                  {item.taken} of {item.capacity} seats taken
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
