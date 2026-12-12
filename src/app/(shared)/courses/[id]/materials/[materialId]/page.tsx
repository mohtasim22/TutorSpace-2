import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { makeQuizAction, makeSummaryAction } from "@/app/(shared)/quizzes/actions";
import { ActionButton } from "@/components/ai/action-button";
import { Badge } from "@/components/ui/badge";
import { formatSize } from "@/lib/file-size";
import { formatClock, formatDay } from "@/lib/time";
import { MAKING_TIMEOUT_MS } from "@/server/ai/summary";
import { getMaterialPage } from "@/server/quizzes/quizzes";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Study a PDF · TutorSpace" };

// Asking Claude takes up to a minute or two; the buttons on this page may run that long.
export const maxDuration = 300;

const QUIZ_WAIT = "Writing your quiz… this takes up to a minute";

// One PDF of the course notes with its AI study tools: the summary (made once, shared by the
// course) and practice quizzes. For the course's tutor and its paid students (an admin may
// look); the server checks that before anything is read.
export default async function MaterialPage({ params }: { params: Promise<{ id: string; materialId: string }> }) {
  const { id, materialId } = await params;
  const now = await pageNow();
  const page = await getMaterialPage(materialId);
  if (!page.ok) {
    if (page.signIn) redirect(`/sign-in?next=${encodeURIComponent(`/courses/${id}/materials/${materialId}`)}`);
    return (
      <div className="flex max-w-2xl flex-col gap-3">
        <h1 className="text-4xl font-extrabold tracking-tight">Study a PDF</h1>
        <p role="alert" className="text-lg text-muted-foreground">
          {page.message}
        </p>
      </div>
    );
  }
  const { course, material, summary, manage } = page;
  const ai = page.canUseAi && page.aiReady;
  const summaryBeingMade =
    !summary && page.summaryStartedAt !== null && now.getTime() - page.summaryStartedAt.getTime() < MAKING_TIMEOUT_MS;

  return (
    <>
      <Link href={`/courses/${course.id}#notes`} className="self-start font-medium text-muted-foreground hover:text-foreground">
        ← {course.title}
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Badge variant="secondary">PDF</Badge>
          <h1 className="text-4xl font-extrabold tracking-tight">{material.title}</h1>
          <p className="text-sm text-faint tabular-nums">
            Added {formatDay(material.createdAt)}, {formatClock(material.createdAt)}
            {material.sizeBytes !== null && ` · ${formatSize(material.sizeBytes)}`} ·{" "}
            <a href={material.fileUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline-offset-4 hover:underline">
              Open the PDF
            </a>
          </p>
        </div>
        {ai && (
          <ActionButton
            action={makeQuizAction}
            fields={{ materialId: material.id }}
            label={manage ? "Make a quiz for the class" : "Practice quiz"}
            pendingLabel={QUIZ_WAIT}
            variant="default"
            size="lg"
          />
        )}
      </div>
      {page.canUseAi && !page.aiReady && (
        <p className="max-w-3xl rounded-xl bg-band p-5 text-muted-foreground">
          The AI study tools aren&apos;t set up on this server yet.
        </p>
      )}

      <section aria-labelledby="summary-h" className="flex max-w-3xl flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="summary-h" className="font-heading text-2xl font-bold">
            Summary
          </h2>
          <Badge variant="secondary">Made by AI from the PDF</Badge>
        </div>
        {summary ? (
          <div className="flex flex-col gap-5 rounded-xl bg-card p-6">
            <p className="text-lg whitespace-pre-line">{summary.overview}</p>
            <div className="flex flex-col gap-2">
              <h3 className="font-heading text-lg font-bold">Key points</h3>
              <ul className="flex list-disc flex-col gap-1.5 pl-5">
                {summary.keyPoints.map((point, i) => (
                  <li key={i}>{point}</li>
                ))}
              </ul>
            </div>
            {summary.keyTerms.length > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className="font-heading text-lg font-bold">Key terms</h3>
                <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[minmax(8rem,auto)_1fr]">
                  {summary.keyTerms.map((term, i) => (
                    <div key={i} className="contents">
                      <dt className="font-bold">{term.term}</dt>
                      <dd className="text-muted-foreground">{term.meaning}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm text-faint tabular-nums">
                Made {formatDay(summary.madeAt)}, {formatClock(summary.madeAt)}
              </span>
              {manage && page.aiReady && (
                <ActionButton
                  action={makeSummaryAction}
                  fields={{ materialId: material.id, regenerate: "1" }}
                  label="Make it again"
                  pendingLabel="Writing the summary… this takes up to a minute"
                  variant="ghost"
                  size="sm"
                />
              )}
            </div>
          </div>
        ) : summaryBeingMade ? (
          <p role="status" className="rounded-xl bg-band p-5 text-muted-foreground">
            The summary is being written right now. Refresh in a minute.
          </p>
        ) : ai ? (
          <div className="flex flex-col items-start gap-3 rounded-xl bg-band p-5">
            <p className="text-muted-foreground">No summary yet. It is made once and shared with everyone in the course.</p>
            <ActionButton
              action={makeSummaryAction}
              fields={{ materialId: material.id }}
              label="Make a summary"
              pendingLabel="Writing the summary… this takes up to a minute"
            />
          </div>
        ) : (
          <p className="rounded-xl bg-band p-5 text-muted-foreground">No summary yet.</p>
        )}
      </section>

      {page.role === "STUDENT" && (
        <QuizList
          id="my-quizzes"
          heading="Your practice quizzes"
          note="Only you can see these. AI-generated, not reviewed by your tutor."
          empty="None yet. “Practice quiz” makes a new one from this PDF."
          quizzes={page.myQuizzes}
        />
      )}
      <QuizList
        id="class-quizzes"
        heading={manage ? "Quizzes for the class" : "From your tutor"}
        note={manage ? "Claude writes a draft; check it, then share it with the class." : "Reviewed by your tutor."}
        empty={manage ? "None yet." : "Your tutor hasn't shared a quiz on this PDF yet."}
        quizzes={page.courseQuizzes}
        showState={manage || page.role === "ADMIN"}
      />

      {(manage || page.role === "ADMIN") && (
        <section id="reports" aria-labelledby="reports-h" className="flex max-w-3xl scroll-mt-6 flex-col gap-3">
          <h2 id="reports-h" className="font-heading text-2xl font-bold">
            Problems students reported
          </h2>
          {page.reports.length === 0 ? (
            <p className="rounded-xl bg-band p-5 text-muted-foreground">No reports.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {page.reports.map((report) => (
                <li key={report.id} className="flex flex-col gap-2 rounded-xl bg-card p-5">
                  <p className="text-sm text-faint tabular-nums">
                    {report.reporter} · question {report.questionNumber} of{" "}
                    {report.quiz.kind === "COURSE" ? (
                      <Link href={`/quizzes/${report.quiz.id}`} className="text-primary underline-offset-4 hover:underline">
                        {report.quiz.title}
                      </Link>
                    ) : (
                      "their own practice quiz"
                    )}{" "}
                    · {formatDay(report.createdAt)}, {formatClock(report.createdAt)}
                  </p>
                  <p className="whitespace-pre-line">{report.question}</p>
                  {report.note && <p className="rounded-lg bg-band p-3 text-muted-foreground">“{report.note}”</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}

function QuizList({
  id,
  heading,
  note,
  empty,
  quizzes,
  showState = false,
}: {
  id: string;
  heading: string;
  note: string;
  empty: string;
  quizzes: { id: string; title: string; publishedAt: Date | null; createdAt: Date; questionCount: number }[];
  showState?: boolean;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="flex max-w-3xl scroll-mt-6 flex-col gap-3">
      <h2 id={`${id}-h`} className="font-heading text-2xl font-bold">
        {heading}
      </h2>
      <p className="text-muted-foreground">{note}</p>
      {quizzes.length === 0 ? (
        <p className="rounded-xl bg-band p-5 text-muted-foreground">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {quizzes.map((quiz) => (
            <li key={quiz.id}>
              <Link
                href={`/quizzes/${quiz.id}`}
                className="flex flex-col gap-1 rounded-xl bg-card p-5 hover:bg-raised focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
              >
                <span className="flex flex-wrap items-center gap-2">
                  {showState &&
                    (quiz.publishedAt ? <Badge variant="success">Shared</Badge> : <Badge variant="warning">Draft</Badge>)}
                  <span className="font-bold">{quiz.title}</span>
                </span>
                <span className="text-sm text-faint tabular-nums">
                  {quiz.questionCount} {quiz.questionCount === 1 ? "question" : "questions"} · made {formatDay(quiz.createdAt)},{" "}
                  {formatClock(quiz.createdAt)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
