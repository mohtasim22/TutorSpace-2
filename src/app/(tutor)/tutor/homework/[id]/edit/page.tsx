import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DeleteHomeworkForm, HomeworkForm } from "@/components/course/homework-form";
import { toDhakaInput } from "@/lib/time";
import { getHomeworkForEdit } from "@/server/homework/homework";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Edit homework · TutorSpace" };

export default async function EditHomeworkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [homework, now] = await Promise.all([getHomeworkForEdit(id), pageNow()]);
  // Not the tutor's own (active) course: the same "not found" either way.
  if (!homework) notFound();
  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">Edit homework</h1>
      <HomeworkForm
        courseId={homework.courseId}
        homeworkId={homework.id}
        minDue={toDhakaInput(now)}
        initial={{
          title: homework.title,
          instructions: homework.instructions,
          dueAt: toDhakaInput(homework.dueAt),
          maxPoints: String(homework.maxPoints),
        }}
      />
      <DeleteHomeworkForm homeworkId={homework.id} />
    </>
  );
}
