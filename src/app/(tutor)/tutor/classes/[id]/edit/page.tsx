import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ClassForm } from "@/components/tutor/class-form";
import { DeleteClassForm } from "@/components/tutor/delete-class-form";
import { toDhakaInput } from "@/lib/time";
import { requireRole } from "@/server/auth/session";
import { getMyClass } from "@/server/classes/classes";
import { hasStarted } from "@/server/classes/rules";
import { getMyTutorProfile } from "@/server/tutors/profile";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Edit class · TutorSpace" };

export default async function EditClassPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("TUTOR");
  const { id } = await params;
  const [item, profile] = await Promise.all([getMyClass(id), getMyTutorProfile()]);
  if (!item) notFound();
  const now = await pageNow();
  // A started class is locked (the server refuses changes too).
  if (profile?.status !== "APPROVED" || hasStarted(item.startsAt, now)) redirect(`/tutor/courses/${item.courseId}`);
  const minutes = Math.round((item.endsAt.getTime() - item.startsAt.getTime()) / 60_000);

  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">Edit class</h1>
      <ClassForm
        courseId={item.courseId}
        classId={item.id}
        minStart={toDhakaInput(now)}
        initial={{
          title: item.title,
          description: item.description ?? "",
          startsAt: toDhakaInput(item.startsAt),
          durationMinutes: String(minutes),
          capacity: String(item.capacity),
          priceBdt: String(item.priceBdt),
        }}
      />
      <DeleteClassForm classId={item.id} />
    </>
  );
}