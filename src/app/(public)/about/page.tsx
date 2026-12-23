import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "About · TutorSpace" };

const PROMISES = [
  {
    title: "A real class, not a video",
    text: "Each class happens live, at a set time, with a set number of seats. The tutor teaches on video and on a shared whiteboard, and you can ask questions as they go.",
  },
  {
    title: "Only the class can enter",
    text: "A class room is private. The tutor and the students who paid for that class can enter, from 15 minutes before the start to 15 minutes after the end. The video and the whiteboard ask the same check, so they always agree.",
  },
  {
    title: "Pay for a seat, get it back if plans change",
    text: "You pay through SSLCommerz with card, bKash, Nagad or Rocket. Cancel 24 hours or more before the class and the money comes back in full; if the tutor cancels or changes the time, you can always get it back.",
  },
  {
    title: "Tutors are checked",
    text: "Every tutor's profile is read and approved by an admin before their classes can be booked. Students who attended can rate the class.",
  },
];

// What TutorSpace is and what it promises, in plain words.
export default function AboutPage() {
  return (
    <>
      <div className="flex max-w-3xl flex-col gap-4">
        <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">About TutorSpace</h1>
        <p className="text-lg text-muted-foreground">
          TutorSpace is an online classroom for Bangladesh. Tutors run live classes with video and a shared whiteboard;
          students book a seat, pay with the money they already use, and join from their browser. The notes, homework and
          practice for a course stay together in one place.
        </p>
      </div>

      <section aria-labelledby="promises" className="flex flex-col gap-5">
        <h2 id="promises" className="font-heading text-2xl font-bold">
          What we stand for
        </h2>
        <ul className="grid gap-4 md:grid-cols-2">
          {PROMISES.map((promise) => (
            <li key={promise.title} className="flex flex-col gap-2 rounded-xl bg-card p-6">
              <span className="font-heading text-xl font-bold">{promise.title}</span>
              <span className="text-muted-foreground">{promise.text}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="project" className="flex max-w-3xl flex-col gap-3 border-t-2 border-dashed border-border pt-6">
        <h2 id="project" className="font-heading text-2xl font-bold">
          The project
        </h2>
        <p className="text-muted-foreground">
          TutorSpace is an MEng thesis project at Brac University. This second version rebuilds the first one as a single
          app around one idea: each class is one record, and one check on the server decides who may enter it.
        </p>
      </section>

      <div className="flex flex-wrap gap-3">
        <Button asChild size="lg">
          <Link href="/tutors">Find a tutor</Link>
        </Button>
        <Button asChild size="lg" variant="secondary">
          <Link href="/sign-up?role=TUTOR">Teach on TutorSpace</Link>
        </Button>
      </div>
    </>
  );
}
