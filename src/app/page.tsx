import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { BellRing, ClipboardCheck, FileText, Presentation, ShieldCheck, Wallet } from "lucide-react";
import { PublicHeader } from "@/components/shell/public-header";
import { SiteFooter } from "@/components/shell/site-footer";
import { Rating } from "@/components/tutor/rating";
import { Button } from "@/components/ui/button";
import { dayLabel, formatClock } from "@/lib/time";
import { comingUp, subjectsWithClasses, topTutors } from "@/server/classes/browse";
import { pageNow } from "@/server/time";


export const metadata: Metadata = { title: "TutorSpace · Live classes with Bangladeshi tutors" };

const STEPS = [
  { title: "Book a seat", text: "Pick a class. Your seat is held for 15 minutes while you pay." },
  { title: "Pay your way", text: "Card, bKash, Nagad or Rocket through SSLCommerz. Your seat is confirmed at once." },
  { title: "Join the class", text: "Video and the whiteboard on one screen. The room opens 15 minutes before the start." },
];

const FEATURES = [
  { icon: Presentation, title: "Video and whiteboard together", text: "See your tutor and work on the same board, in one window." },
  { icon: FileText, title: "Course notes", text: "PDFs from your tutor, with a short summary of each." },
  { icon: ClipboardCheck, title: "Homework and practice", text: "Hand in work, get a grade and feedback, and try practice quizzes." },
  { icon: BellRing, title: "Reminders", text: "A note 30 minutes before class and a day before homework is due." },
  { icon: ShieldCheck, title: "Private rooms", text: "Only the tutor and students who paid for the class can enter." },
  { icon: Wallet, title: "Fair refunds", text: "Cancel 24 hours or more before the class and get all your money back." },
];

// The landing page (D1 mockup): what TutorSpace is, the classes coming up, how it works,
// top tutors, subjects, and an invitation to teach. Everything shown comes from the database;
// the parts that depend on it load inside Suspense, so the page itself appears at once.
export default function HomePage() {
  return (
    <>
      <PublicHeader />
      <main className="flex flex-1 flex-col">
        <section className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-12 px-4 pt-14 pb-16 sm:px-10">
          <div className="flex min-w-0 flex-[3_1_28rem] flex-col gap-6">
            <h1 className="text-5xl leading-[1.04] font-extrabold tracking-tight sm:text-6xl lg:text-7xl">
              Sit in a real class.{" "}
              <span className="text-primary underline decoration-[5px] underline-offset-8">From home.</span>
            </h1>
            <p className="max-w-xl text-lg text-muted-foreground sm:text-xl">
              Live video and a shared whiteboard with tutors from across Bangladesh. Book a seat, pay with bKash, Nagad,
              Rocket or card, and you are in.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/tutors">Find a tutor</Link>
              </Button>
              <Button asChild size="lg" variant="secondary">
                <Link href="/classes">Browse classes</Link>
              </Button>
            </div>
          </div>
          <div className="flex min-w-0 flex-[2_1_20rem] flex-col gap-4 rounded-xl border-b-[6px] border-tray bg-card p-6">
            <span className="text-sm font-bold tracking-[0.08em] text-primary">COMING UP ON THE BOARD</span>
            <Suspense fallback={<p className="text-muted-foreground">Loading the classes…</p>}>
              <ComingUp />
            </Suspense>
          </div>
        </section>

        <section aria-labelledby="steps" className="bg-band py-14">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-7 px-4 sm:px-10">
            <h2 id="steps" className="font-heading text-3xl font-bold tracking-tight sm:text-4xl">
              Three steps. No waiting.
            </h2>
            <ol className="grid gap-5 sm:grid-cols-3">
              {STEPS.map((step, i) => (
                <li key={step.title} className="flex flex-col gap-2 rounded-xl bg-card p-6">
                  <span aria-hidden className="font-heading text-5xl leading-none font-extrabold text-primary">
                    {i + 1}
                  </span>
                  <span className="text-lg font-bold">{step.title}</span>
                  <span className="text-muted-foreground">{step.text}</span>
                </li>
              ))}
            </ol>
            <p className="text-muted-foreground">
              Changed your mind? Cancel 24 hours or more before the class and get all your money back.
            </p>
          </div>
        </section>

        <section aria-labelledby="features" className="mx-auto flex w-full max-w-6xl flex-col gap-7 px-4 py-14 sm:px-10">
          <h2 id="features" className="font-heading text-3xl font-bold tracking-tight sm:text-4xl">
            Everything for the class, in one place
          </h2>
          <ul className="grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4 border-t-2 border-dashed border-border pt-5">
                <Icon aria-hidden className="mt-0.5 size-6 shrink-0 text-primary" />
                <span className="flex flex-col gap-1">
                  <span className="font-bold">{title}</span>
                  <span className="text-muted-foreground">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <Suspense fallback={null}>
          <TopTutors />
        </Suspense>
        <Suspense fallback={null}>
          <Subjects />
        </Suspense>

        <section aria-labelledby="teach" className="bg-band py-14">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-6 px-4 sm:px-10">
            <div className="flex max-w-2xl flex-col gap-2">
              <h2 id="teach" className="font-heading text-3xl font-bold tracking-tight">
                Teach on TutorSpace
              </h2>
              <p className="text-muted-foreground">
                Make your own courses and classes, choose the room size and the price. Students pay before they join, and
                their notes, homework and quizzes stay with the course.
              </p>
            </div>
            <Button asChild size="lg" variant="secondary">
              <Link href="/sign-up?role=TUTOR">Apply to teach</Link>
            </Button>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

// The next classes anyone can book (a full one is shown, greyed, as Full).
async function ComingUp() {
  const now = await pageNow();
  const classes = await comingUp(now);
  if (classes.length === 0) {
    return (
      <p className="text-muted-foreground">
        No classes on the board right now. Tutors add new ones every week:{" "}
        <Link href="/tutors" className="font-semibold text-primary hover:underline">
          see who teaches
        </Link>
        .
      </p>
    );
  }
  return (
    <ul className="flex flex-col">
      {classes.map((item, i) => {
        const full = item.seatsLeft <= 0;
        return (
          <li key={item.id} className={i > 0 ? "border-t-2 border-dashed border-border" : undefined}>
            <Link href={`/classes/${item.id}`} className="group flex items-baseline gap-4 py-3">
              <span className="flex w-24 shrink-0 flex-col">
                <span
                  className={
                    full
                      ? "font-heading text-lg font-bold whitespace-nowrap text-faint tabular-nums"
                      : "font-heading text-lg font-bold whitespace-nowrap tabular-nums"
                  }
                >
                  {formatClock(item.startsAt)}
                </span>
                <span className="text-xs font-semibold text-faint">{dayLabel(item.startsAt, now)}</span>
              </span>
              <span className="flex min-w-0 flex-col">
                <span className={full ? "font-semibold break-words text-faint" : "font-semibold break-words group-hover:underline"}>
                  {item.title}
                </span>
                <span className={full ? "text-sm text-faint" : "text-sm text-muted-foreground"}>
                  {item.tutor.displayName} ·{" "}
                  {full ? "full" : item.seatsLeft === 1 ? "1 seat left" : `${item.seatsLeft} seats left`}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

// The best-rated tutors. Before anyone has been rated, the section is left out.
async function TopTutors() {
  // Read fresh on every visit (ratings change), not baked in when the site is built.
  await connection();
  const tutors = await topTutors();
  if (tutors.length === 0) return null;
  return (
    <section aria-labelledby="top-tutors" className="mx-auto flex w-full max-w-6xl flex-col gap-7 px-4 pb-14 sm:px-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="top-tutors" className="font-heading text-3xl font-bold tracking-tight sm:text-4xl">
          Tutors students rate highly
        </h2>
        <Link href="/tutors" className="font-semibold text-primary hover:underline">
          All tutors →
        </Link>
      </div>
      <ul className="grid gap-4 sm:grid-cols-3">
        {tutors.map((tutor) => (
          <li key={tutor.id}>
            <Link
              href={`/tutors/${tutor.id}`}
              className="flex h-full flex-col gap-1 rounded-xl bg-card p-5 hover:bg-raised focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
            >
              <span className="font-heading text-xl font-bold break-words">{tutor.displayName}</span>
              <Rating avg={tutor.ratingAvg} count={tutor.reviewCount} />
              <span className="break-words text-muted-foreground">{tutor.headline}</span>
              <span className="text-sm text-faint">{tutor.subjects.join(" · ")}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Shortcuts to the subjects that have classes coming up.
async function Subjects() {
  const subjects = await subjectsWithClasses(await pageNow());
  if (subjects.length === 0) return null;
  return (
    <section aria-labelledby="subjects" className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 pb-14 sm:px-10">
      <h2 id="subjects" className="font-heading text-2xl font-bold">
        Classes by subject
      </h2>
      <ul className="flex flex-wrap gap-2">
        {subjects.map((subject) => (
          <li key={subject}>
            <Link
              href={`/classes?subject=${encodeURIComponent(subject)}`}
              className="inline-flex min-h-11 items-center rounded-md bg-card px-4 font-semibold hover:bg-raised"
            >
              {subject}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
