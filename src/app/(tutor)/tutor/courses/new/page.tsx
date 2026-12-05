import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CourseForm } from "@/components/tutor/course-form";
import { requireRole } from "@/server/auth/session";
import { getMyTutorProfile } from "@/server/tutors/profile";

export const metadata: Metadata = { title: "New course · TutorSpace" };

export default async function NewCoursePage() {
  await requireRole("TUTOR");
  const profile = await getMyTutorProfile();
  // The server refuses anyway; this just avoids showing a form that can't be saved.
  if (profile?.status !== "APPROVED") redirect("/tutor/courses");
  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">New course</h1>
      <CourseForm initial={{ title: "", subject: "", description: "" }} />
    </>
  );
}