import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { CourseForm } from "@/components/tutor/course-form";
import { requireRole } from "@/server/auth/session";
import { getMyCourse } from "@/server/courses/courses";
import { getMyTutorProfile } from "@/server/tutors/profile";

export const metadata: Metadata = { title: "Edit course · TutorSpace" };

export default async function EditCoursePage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("TUTOR");
  const { id } = await params;
  const [course, profile] = await Promise.all([getMyCourse(id), getMyTutorProfile()]);
  if (!course) notFound();
  // Only an approved tutor edits, and only an active course (the server checks both again).
  if (profile?.status !== "APPROVED" || course.status !== "ACTIVE") redirect(`/tutor/courses/${id}`);
  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">Edit course</h1>
      <CourseForm courseId={course.id} initial={course} />
    </>
  );
}