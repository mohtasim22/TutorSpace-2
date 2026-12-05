import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { setCourseArchivedAction } from "@/app/(tutor)/tutor/courses/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireRole } from "@/server/auth/session";
import { getMyCourse } from "@/server/courses/courses";
import { getMyTutorProfile } from "@/server/tutors/profile";

export const metadata: Metadata = { title: "Course · TutorSpace" };

export default async function TutorCoursePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  await requireRole("TUTOR");
  const { id } = await params;
  const [course, profile] = await Promise.all([getMyCourse(id), getMyTutorProfile()]);
  if (!course) notFound();
  const { saved } = await searchParams;
  const approved = profile?.status === "APPROVED";
  const archived = course.status === "ARCHIVED";

  return (
    <>
      <Link href="/tutor/courses" className="self-start font-medium text-muted-foreground hover:text-foreground">
        ← All courses
      </Link>
      {saved === "1" && (
        <p role="status" className="font-semibold text-success">
          Course saved.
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
            <Button asChild size="lg">
              <Link href={`/tutor/courses/${course.id}/edit`}>Edit course</Link>
            </Button>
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
    </>
  );
}