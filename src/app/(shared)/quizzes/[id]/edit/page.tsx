import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { QuizEditor } from "@/components/ai/quiz-editor";
import { getQuiz } from "@/server/quizzes/quizzes";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Edit quiz · TutorSpace" };

// The tutor fixes a class quiz. Only the course's tutor reaches the form; the save is checked
// again on the server.
export default async function EditQuizPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await pageNow();
  const page = await getQuiz(id);
  if (!page.ok && "signIn" in page && page.signIn) redirect(`/sign-in?next=${encodeURIComponent(`/quizzes/${id}/edit`)}`);
  if (!page.ok || !page.canEdit) {
    return (
      <div className="flex max-w-2xl flex-col gap-3">
        <h1 className="text-4xl font-extrabold tracking-tight">Edit quiz</h1>
        <p role="alert" className="text-lg text-muted-foreground">
          {page.ok ? "Only the course's tutor can edit this quiz." : page.message}
        </p>
      </div>
    );
  }
  return (
    <>
      <Link href={`/quizzes/${id}`} className="self-start font-medium text-muted-foreground hover:text-foreground">
        ← Back to the quiz
      </Link>
      <h1 className="text-4xl font-extrabold tracking-tight">Edit quiz</h1>
      <div className="max-w-3xl">
        <QuizEditor quizId={id} title={page.quiz.title} questions={page.quiz.questions} />
      </div>
    </>
  );
}
