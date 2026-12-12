import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { deleteAnnouncementAction, deleteMaterialAction } from "@/app/(shared)/courses/actions";
import { AnnouncementForm } from "@/components/course/announcement-form";
import { ConfirmDelete } from "@/components/course/confirm-delete";
import { HomeworkBadge } from "@/components/course/homework-badge";
import { PdfUploadForm } from "@/components/course/pdf-upload-form";
import { RenameMaterial } from "@/components/course/rename-material";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cloudinaryThumbnail } from "@/lib/cloudinary";
import { formatSize } from "@/lib/file-size";
import { homeFor } from "@/lib/roles";
import { formatClock, formatDay } from "@/lib/time";
import { getCourseSpace } from "@/server/courses/space";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Course · TutorSpace" };

const SAVED: Record<string, string> = {
  homework: "Homework saved. Students in the course are notified.",
  "homework-deleted": "Homework deleted.",
};

// A course's space: announcements, notes and files (PDFs and saved whiteboards) and homework.
// For the course's tutor, an admin, and the students who have paid for a class in it; the
// server checks that before anything is read. Only the tutor sees the buttons that change it.
export default async function CourseSpacePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const { id } = await params;
  const now = await pageNow();
  const space = await getCourseSpace(id, now);
  if (!space.ok) {
    if (space.signIn) redirect(`/sign-in?next=${encodeURIComponent(`/courses/${id}`)}`);
    return (
      <div className="flex max-w-2xl flex-col gap-3">
        <h1 className="text-4xl font-extrabold tracking-tight">Course</h1>
        <p role="alert" className="text-lg text-muted-foreground">
          {space.message}
        </p>
      </div>
    );
  }
  const { saved } = await searchParams;
  const { course, manage } = space;
  const canAdd = manage && !course.archived;
  const back = space.user.role === "TUTOR" ? `/tutor/courses/${course.id}` : homeFor(space.user.role);

  return (
    <>
      <Link href={back} className="self-start font-medium text-muted-foreground hover:text-foreground">
        {space.user.role === "TUTOR" ? "← Classes in this course" : "← Back to your home"}
      </Link>
      {saved && SAVED[saved] && (
        <p role="status" className="font-semibold text-success">
          {SAVED[saved]}
        </p>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          {course.archived && <Badge variant="secondary">Archived</Badge>}
          <p className="text-sm text-faint">{course.tutorName}</p>
          <h1 className="text-4xl font-extrabold tracking-tight">{course.title}</h1>
        </div>
        {canAdd && (
          <Button asChild size="lg">
            <Link href={`/tutor/courses/${course.id}/homework/new`}>New homework</Link>
          </Button>
        )}
      </div>
      <nav aria-label="On this page" className="flex flex-wrap gap-4 text-sm font-semibold">
        <a href="#announcements" className="text-primary underline-offset-4 hover:underline">
          Announcements
        </a>
        <a href="#notes" className="text-primary underline-offset-4 hover:underline">
          Notes and files
        </a>
        <a href="#homework" className="text-primary underline-offset-4 hover:underline">
          Homework
        </a>
      </nav>

      <section id="announcements" aria-labelledby="announcements-h" className="flex max-w-3xl scroll-mt-6 flex-col gap-3">
        <h2 id="announcements-h" className="font-heading text-2xl font-bold">
          Announcements
        </h2>
        {canAdd && <AnnouncementForm courseId={course.id} />}
        {space.announcements.length === 0 ? (
          <p className="rounded-xl bg-band p-5 text-muted-foreground">No announcements yet.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {space.announcements.map((item) => (
              <li key={item.id} className="flex flex-col gap-2 rounded-xl bg-card p-5">
                <p className="whitespace-pre-line">{item.body}</p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm text-faint tabular-nums">
                    {formatDay(item.createdAt)}, {formatClock(item.createdAt)}
                  </span>
                  {manage && (
                    <ConfirmDelete
                      action={deleteAnnouncementAction}
                      fields={{ announcementId: item.id }}
                      question="Delete this announcement for everyone?"
                    />
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="notes" aria-labelledby="notes-h" className="flex scroll-mt-6 flex-col gap-3">
        <h2 id="notes-h" className="font-heading text-2xl font-bold">
          Notes and files
        </h2>
        {canAdd && (
          <div className="max-w-3xl">
            <PdfUploadForm courseId={course.id} />
          </div>
        )}
        {space.materials.length === 0 ? (
          <p className="max-w-3xl rounded-xl bg-band p-5 text-muted-foreground">
            Nothing here yet. PDFs the tutor adds, and whiteboards saved during a class, appear here.
          </p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {space.materials.map((item) => (
              <li key={item.id} className="flex flex-col gap-3 rounded-xl bg-card p-4">
                {item.kind === "BOARD" ? (
                  <a
                    href={item.fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block overflow-hidden rounded-md bg-band"
                  >
                    {/* A plain <img>: Cloudinary already serves the right size (the thumbnail address). */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={cloudinaryThumbnail(item.fileUrl, 640)}
                      alt={`Picture of the whiteboard: ${item.title}`}
                      className="aspect-video w-full object-contain"
                      loading="lazy"
                    />
                  </a>
                ) : (
                  <a
                    href={item.fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex aspect-video items-center justify-center rounded-md bg-band font-heading text-3xl font-bold text-primary hover:bg-raised"
                  >
                    PDF<span className="sr-only">: open {item.title}</span>
                  </a>
                )}
                <div className="flex flex-col gap-1">
                  <Badge variant="secondary">{item.kind === "BOARD" ? "Whiteboard" : "PDF"}</Badge>
                  <a
                    href={item.fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold underline-offset-4 hover:underline"
                  >
                    {item.title}
                  </a>
                  <span className="text-sm text-faint tabular-nums">
                    Added {formatDay(item.createdAt)}, {formatClock(item.createdAt)}
                    {item.sizeBytes !== null && ` · ${formatSize(item.sizeBytes)}`}
                  </span>
                </div>
                {item.kind === "PDF" && (
                  <Link
                    href={`/courses/${course.id}/materials/${item.id}`}
                    className="self-start font-semibold text-primary underline-offset-4 hover:underline"
                  >
                    Summary and practice quiz →
                  </Link>
                )}
                {manage && (
                  <div className="flex flex-wrap gap-1">
                    <RenameMaterial materialId={item.id} title={item.title} />
                    <ConfirmDelete
                      action={deleteMaterialAction}
                      fields={{ materialId: item.id }}
                      question="Remove this file from the course notes?"
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="homework" aria-labelledby="homework-h" className="flex max-w-3xl scroll-mt-6 flex-col gap-3">
        <h2 id="homework-h" className="font-heading text-2xl font-bold">
          Homework
        </h2>
        {space.homework.length === 0 ? (
          <p className="rounded-xl bg-band p-5 text-muted-foreground">No homework yet.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {space.homework.map((item) => (
              <li key={item.id}>
                <Link
                  href={`/courses/${course.id}/homework/${item.id}`}
                  className="flex flex-col gap-1 rounded-xl bg-card p-5 hover:bg-raised focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    {item.state && <HomeworkBadge state={item.state} />}
                    <span className="font-bold">{item.title}</span>
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    Due {formatDay(item.dueAt)}, {formatClock(item.dueAt)} · out of {item.maxPoints}
                  </span>
                  {item.mine?.gradedAt && item.mine.points !== null && (
                    <span className="font-semibold tabular-nums">
                      Your grade: {item.mine.points} of {item.maxPoints}
                    </span>
                  )}
                  {item.handedIn !== null && (
                    <span className="text-sm text-faint tabular-nums">
                      {item.handedIn} handed in · {item.graded} graded
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
