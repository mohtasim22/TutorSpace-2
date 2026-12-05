import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ClassForm } from "@/components/tutor/class-form";
import { toDhakaInput } from "@/lib/time";
import { requireRole } from "@/server/auth/session";
import { getMyCourse } from "@/server/courses/courses";
import { getMyTutorProfile } from "@/server/tutors/profile";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "New class · TutorSpace" };

export default async function NewClassPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("TUTOR");
  const { id } = await params;
  const [course, profile] = await Promise.all([getMyCourse(id), getMyTutorProfile()]);
  if (!course) notFound();
  // The server refuses anyway; this just avoids showing a form that can't be saved.
  if (profile?.status !== "APPROVED" || course.status !== "ACTIVE") redirect(`/tutor/courses/${id}`);
  return (
    <>
      <div className="flex flex-col gap-1">
        <p className="text-muted-foreground">{course.title}</p>
        <h1 className="text-4xl font-extrabold tracking-tight">New class</h1>
      </div>
      <ClassForm
        courseId={course.id}
        minStart={toDhakaInput(await pageNow())}
        initial={{ title: "", description: "", startsAt: "", durationMinutes: "60", capacity: "", priceBdt: "" }}
      />
    </>
  );
}