import type { Metadata } from "next";
import Link from "next/link";
import { DayBadge } from "@/components/classes/day-badge";
import { NextClassBanner } from "@/components/dashboard/next-class-banner";
import { TutorStatusCard } from "@/components/tutor/status-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { dayLabel, formatClock, greeting } from "@/lib/time";
import { requireRole } from "@/server/auth/session";
import { tutorHome } from "@/server/tutors/dashboard";
import { getMyTutorProfile } from "@/server/tutors/profile";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Home · TutorSpace" };

// The tutor's home (D1 mockup): the next class in yellow, the rest of the week with how full
// each room is, and what is waiting (work to grade, problems reported on class quizzes).
export default async function TutorHomePage() {
  // The layout checks too, but every page checks for itself (see the student home).
  const user = await requireRole("TUTOR");
  const now = await pageNow();
  const profile = await getMyTutorProfile();
  const hello = (
    <h1 className="text-4xl font-extrabold tracking-tight">
      {greeting(now)}, {user.name.split(" ")[0]}.
    </h1>
  );

  // Until an admin approves the profile, there are no classes: say where things stand.
  if (profile?.status !== "APPROVED") {
    return (
      <>
        {hello}
        <TutorStatusCard status={profile?.status ?? null} reviewNote={profile?.reviewNote} />
        <div>
          <Button asChild size="lg" variant={profile ? "secondary" : "default"}>
            <Link href={profile ? "/tutor/profile" : "/tutor/profile/edit"}>
              {profile ? "See your profile" : "Write your profile"}
            </Link>
          </Button>
        </div>
      </>
    );
  }

  const { classes, toGrade, reports } = await tutorHome(now);
  const [next, ...rest] = classes;
  const nothingWaiting = toGrade.length === 0 && reports.length === 0;

  return (
    <>
      {hello}

      {next && (
        <NextClassBanner
          label="YOUR NEXT CLASS"
          item={next}
          detail={`${next.course.title} · ${formatClock(next.startsAt)} to ${formatClock(next.endsAt)} · ${next.taken} of ${next.capacity} ${next.capacity === 1 ? "seat" : "seats"} taken`}
          now={now}
          detailsHref={`/tutor/courses/${next.course.id}`}
        />
      )}

      <div className="flex flex-wrap gap-6">
        <section aria-labelledby="week" className="flex min-w-0 flex-[3_1_28rem] flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="week" className="font-heading text-2xl font-bold">
              {next ? "Also this week" : "This week"}
            </h2>
            <Link href="/tutor/schedule" className="font-semibold text-primary hover:underline">
              Schedule →
            </Link>
          </div>
          {rest.length === 0 ? (
            <p className="rounded-xl bg-card p-5 text-muted-foreground">
              {next ? "No other classes in the next 7 days." : "No classes in the next 7 days. Add one from a course."}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {rest.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/tutor/courses/${c.course.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card px-5 py-4 hover:bg-raised"
                  >
                    <span className="flex min-w-0 items-center gap-4">
                      <DayBadge date={c.startsAt} />
                      <span className="flex min-w-0 flex-col">
                        <span className="font-bold break-words">{c.title}</span>
                        <span className="text-sm text-muted-foreground tabular-nums">
                          {dayLabel(c.startsAt, now)}, {formatClock(c.startsAt)} · {c.course.title}
                        </span>
                      </span>
                    </span>
                    <Badge variant={c.taken >= c.capacity ? "destructive" : "secondary"} className="tabular-nums">
                      {c.taken >= c.capacity ? "Full" : `${c.taken} of ${c.capacity} taken`}
                    </Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="todo" className="flex min-w-0 flex-[2_1_18rem] flex-col gap-3">
          <h2 id="todo" className="font-heading text-2xl font-bold">
            To do
          </h2>
          {nothingWaiting ? (
            <p className="rounded-xl bg-card p-5 text-muted-foreground">
              Nothing waiting. Homework to grade and reported quiz problems show here.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {toGrade.map((h) => (
                <li key={h.id}>
                  <Link
                    href={`/courses/${h.courseId}/homework/${h.id}`}
                    className="flex flex-col rounded-xl bg-card px-5 py-4 hover:bg-raised"
                  >
                    <span className="font-bold break-words">Grade: {h.title}</span>
                    <span className="text-sm text-warning tabular-nums">
                      {h.waiting} {h.waiting === 1 ? "answer" : "answers"} waiting
                    </span>
                    <span className="text-sm text-faint">{h.course.title}</span>
                  </Link>
                </li>
              ))}
              {reports.map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/courses/${r.quiz.courseId}/materials/${r.quiz.materialId}`}
                    className="flex flex-col rounded-xl bg-card px-5 py-4 hover:bg-raised"
                  >
                    <span className="font-bold break-words">Problem reported: {r.quiz.title}</span>
                    <span className="text-sm text-muted-foreground">Question {r.questionNumber}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link href="/tutor/courses" className="font-semibold text-primary hover:underline">
            Your courses →
          </Link>
        </section>
      </div>
    </>
  );
}
