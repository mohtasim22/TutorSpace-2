import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { GradeForm } from "@/components/course/grade-form";
import { HomeworkBadge } from "@/components/course/homework-badge";
import { SubmitWorkForm } from "@/components/course/submit-work-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatSize } from "@/lib/file-size";
import { formatClock, formatDay } from "@/lib/time";
import { getHomeworkPage } from "@/server/homework/homework";
import { isLate } from "@/server/homework/rules";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Homework · TutorSpace" };

function when(date: Date) {
  return `${formatDay(date)}, ${formatClock(date)}`;
}

type Work = {
  fileUrl: string;
  fileName: string;
  sizeBytes: number;
  note: string | null;
  submittedAt: Date;
  points: number | null;
  feedback: string | null;
  gradedAt: Date | null;
};

// One handed-in piece of work: the file, when, Late or not, and the note.
function WorkSummary({ work, dueAt }: { work: Work; dueAt: Date }) {
  return (
    <div className="flex flex-col gap-1">
      <a
        href={work.fileUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="self-start font-semibold text-primary underline-offset-4 hover:underline"
      >
        {work.fileName}
      </a>
      <span className="flex flex-wrap items-center gap-2 text-sm text-faint tabular-nums">
        Handed in {when(work.submittedAt)} · {formatSize(work.sizeBytes)}
        {isLate(work.submittedAt, dueAt) && <Badge variant="warning">Late</Badge>}
      </span>
      {work.note && <p className="whitespace-pre-line text-muted-foreground">&ldquo;{work.note}&rdquo;</p>}
    </div>
  );
}

// One homework. A student sees the task, hands in or replaces their work until it is graded,
// then sees the grade. The course's tutor sees everyone's work and grades it.
export default async function HomeworkPage({ params }: { params: Promise<{ id: string; homeworkId: string }> }) {
  const { id, homeworkId } = await params;
  const now = await pageNow();
  const page = await getHomeworkPage(homeworkId, now);
  if (!page.ok) {
    if ("signIn" in page && page.signIn) {
      redirect(`/sign-in?next=${encodeURIComponent(`/courses/${id}/homework/${homeworkId}`)}`);
    }
    return (
      <div className="flex max-w-2xl flex-col gap-3">
        <h1 className="text-4xl font-extrabold tracking-tight">Homework</h1>
        <p role="alert" className="text-lg text-muted-foreground">
          {page.message}
        </p>
      </div>
    );
  }
  const { homework, course } = page;
  if (homework.courseId !== id) notFound(); // the address must name the homework's own course

  return (
    <>
      <Link href={`/courses/${course.id}#homework`} className="self-start font-medium text-muted-foreground hover:text-foreground">
        ← {course.title}
      </Link>
      <div className="flex max-w-3xl flex-col gap-2">
        {page.state && (
          <span>
            <HomeworkBadge state={page.state} />
          </span>
        )}
        <h1 className="text-4xl font-extrabold tracking-tight">{homework.title}</h1>
        <p className="text-lg text-muted-foreground tabular-nums">
          Due {when(homework.dueAt)} · out of {homework.maxPoints}
        </p>
      </div>
      <p className="max-w-3xl rounded-xl bg-card p-5 whitespace-pre-line">{homework.instructions}</p>
      {page.manage && !course.archived && (
        <Button asChild variant="secondary" className="self-start">
          <Link href={`/tutor/homework/${homework.id}/edit`}>Edit homework</Link>
        </Button>
      )}

      {page.user.role === "STUDENT" && (
        <section aria-label="Your work" className="flex max-w-3xl flex-col gap-4">
          {page.mine && (
            <div className="flex flex-col gap-3 rounded-xl bg-card p-5">
              <h2 className="font-heading text-xl font-bold">Your work</h2>
              <WorkSummary work={page.mine} dueAt={homework.dueAt} />
              {page.mine.gradedAt && page.mine.points !== null ? (
                <div className="flex flex-col gap-1 rounded-lg bg-success-soft p-4">
                  <span className="font-heading text-2xl font-bold text-success tabular-nums">
                    {page.mine.points} of {homework.maxPoints}
                  </span>
                  {page.mine.feedback && <p className="whitespace-pre-line">{page.mine.feedback}</p>}
                  <span className="text-sm text-muted-foreground tabular-nums">Graded {when(page.mine.gradedAt)}</span>
                </div>
              ) : (
                <p className="text-muted-foreground">Not graded yet. You can replace your work until it is.</p>
              )}
            </div>
          )}
          {!page.mine?.gradedAt && (
            <>
              {now > homework.dueAt && (
                <p className="font-semibold text-warning">
                  The due time has passed. You can still hand in, and it will show as Late.
                </p>
              )}
              <SubmitWorkForm homeworkId={homework.id} replacing={!!page.mine} />
            </>
          )}
        </section>
      )}

      {page.submissions && (
        <section aria-labelledby="work-h" className="flex max-w-3xl flex-col gap-3">
          <h2 id="work-h" className="font-heading text-2xl font-bold">
            Handed in ({page.submissions.length})
          </h2>
          {page.submissions.length === 0 ? (
            <p className="rounded-xl bg-band p-5 text-muted-foreground">Nobody has handed in work yet.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {page.submissions.map((work) => (
                <li key={work.id} className="flex flex-col gap-3 rounded-xl bg-card p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">{work.student.name}</span>
                    {work.gradedAt ? (
                      <Badge variant="success">
                        {work.points} of {homework.maxPoints}
                      </Badge>
                    ) : (
                      <Badge variant="secondary">Not graded</Badge>
                    )}
                  </div>
                  <WorkSummary work={work} dueAt={homework.dueAt} />
                  {page.manage ? (
                    <GradeForm
                      key={work.submittedAt.toISOString()}
                      submissionId={work.id}
                      seenSubmittedAt={work.submittedAt.toISOString()}
                      maxPoints={homework.maxPoints}
                      points={work.points}
                      feedback={work.feedback}
                    />
                  ) : (
                    work.feedback && <p className="whitespace-pre-line text-muted-foreground">{work.feedback}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}
