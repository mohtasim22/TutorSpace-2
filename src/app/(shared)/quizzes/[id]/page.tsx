import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { deleteQuizAction, publishQuizAction, unpublishQuizAction } from "@/app/(shared)/quizzes/actions";
import { ActionButton } from "@/components/ai/action-button";
import { QuizPlayer } from "@/components/ai/quiz-player";
import { ConfirmDelete } from "@/components/course/confirm-delete";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatClock, formatDay } from "@/lib/time";
import { getQuiz, materialLink } from "@/server/quizzes/quizzes";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Practice quiz · TutorSpace" };

// One practice quiz. A student's own quiz is private to them and labelled as not reviewed; a
// class quiz is shared by the tutor after checking it. The tutor also edits, shares and takes
// back their class quizzes here. Who may open which quiz is decided on the server (getQuiz).
export default async function QuizPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const { id } = await params;
  await pageNow();
  const page = await getQuiz(id);
  if (!page.ok) {
    if ("signIn" in page && page.signIn) redirect(`/sign-in?next=${encodeURIComponent(`/quizzes/${id}`)}`);
    return (
      <div className="flex max-w-2xl flex-col gap-3">
        <h1 className="text-4xl font-extrabold tracking-tight">Practice quiz</h1>
        <p role="alert" className="text-lg text-muted-foreground">
          {page.message}
        </p>
      </div>
    );
  }
  const { quiz } = page;
  const { saved } = await searchParams;
  const reviewed = quiz.kind === "COURSE";

  return (
    <>
      <Link
        href={materialLink(quiz.courseId, quiz.materialId)}
        className="self-start font-medium text-muted-foreground hover:text-foreground"
      >
        ← {quiz.material.title}
      </Link>
      {saved && (
        <p role="status" className="font-semibold text-success">
          Changes saved.
        </p>
      )}
      <div className="flex max-w-3xl flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          {reviewed ? (
            quiz.publishedAt ? (
              <Badge variant="success">Reviewed by your tutor</Badge>
            ) : (
              <Badge variant="warning">Draft: only you can see it</Badge>
            )
          ) : (
            <Badge variant="warning">AI-generated, not reviewed by your tutor</Badge>
          )}
          <Badge variant="secondary">Practice only, never graded</Badge>
        </div>
        <h1 className="text-4xl font-extrabold tracking-tight">{quiz.title}</h1>
        <p className="text-sm text-faint tabular-nums">
          {page.course.title} · made {formatDay(quiz.createdAt)}, {formatClock(quiz.createdAt)}
          {quiz.publishedAt && ` · shared ${formatDay(quiz.publishedAt)}, ${formatClock(quiz.publishedAt)}`}
        </p>
      </div>

      {page.canEdit && (
        <section aria-label="Quiz for the class" className="flex max-w-3xl flex-wrap items-start gap-3 rounded-xl bg-band p-5">
          {quiz.publishedAt ? (
            <>
              <p className="w-full text-muted-foreground">The class can see this quiz.</p>
              <Button asChild variant="secondary">
                <Link href={`/quizzes/${quiz.id}/edit`}>Edit questions</Link>
              </Button>
              <ActionButton
                action={unpublishQuizAction}
                fields={{ quizId: quiz.id }}
                label="Hide from the class"
                pendingLabel="Hiding…"
                variant="ghost"
              />
            </>
          ) : (
            <>
              <p className="w-full text-muted-foreground">
                Claude wrote this draft. Try it below, fix anything that is wrong, then share it: the students in the
                course are notified.
              </p>
              <ActionButton
                action={publishQuizAction}
                fields={{ quizId: quiz.id }}
                label="Share with the class"
                pendingLabel="Sharing…"
                variant="default"
              />
              <Button asChild variant="secondary">
                <Link href={`/quizzes/${quiz.id}/edit`}>Edit questions</Link>
              </Button>
            </>
          )}
        </section>
      )}

      <div className="max-w-3xl">
        <QuizPlayer quizId={quiz.id} questions={quiz.questions} canReport={page.canReport} />
      </div>

      {page.canDelete && (
        <div className="max-w-3xl">
          <ConfirmDelete
            action={deleteQuizAction}
            fields={{ quizId: quiz.id }}
            question={reviewed ? "Delete this quiz for the whole class?" : "Delete this practice quiz?"}
          />
        </div>
      )}
    </>
  );
}
