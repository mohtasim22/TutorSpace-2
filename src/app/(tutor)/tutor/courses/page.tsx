import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireRole } from "@/server/auth/session";
import { listMyCourses } from "@/server/courses/courses";
import { getMyTutorProfile } from "@/server/tutors/profile";

export const metadata: Metadata = { title: "Your courses · TutorSpace" };

export default async function TutorCoursesPage() {
  await requireRole("TUTOR");
  const [profile, courses] = await Promise.all([getMyTutorProfile(), listMyCourses()]);
  const approved = profile?.status === "APPROVED";

  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">Your courses</h1>
      {approved ? (
        <div>
          <Button asChild size="lg">
            <Link href="/tutor/courses/new">New course</Link>
          </Button>
        </div>
      ) : (
        <p className="rounded-xl bg-card p-5 text-muted-foreground">
          You can create courses once an admin has approved your profile.
        </p>
      )}

      {courses.length === 0 && approved && (
        <p className="rounded-xl bg-card p-5 text-muted-foreground">
          No courses yet. A course groups your classes on one topic, for example &quot;HSC Physics: Mechanics&quot;.
        </p>
      )}
      {courses.length > 0 && (
        <ul className="flex flex-col gap-3">
          {courses.map((course) => (
            <li key={course.id}>
              <Link
                href={`/tutor/courses/${course.id}`}
                className="flex flex-col gap-1 rounded-xl bg-card p-5 hover:bg-raised focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
              >
                <span className="flex flex-wrap items-center gap-2 font-bold">
                  {course.title}
                  {course.status === "ARCHIVED" && <Badge variant="secondary">Archived</Badge>}
                </span>
                <span className="text-muted-foreground">{course.subject}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}