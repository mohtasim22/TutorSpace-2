import type { Metadata } from "next";
import Link from "next/link";
import { HomeworkBadge } from "@/components/course/homework-badge";
import { formatClock, formatDay } from "@/lib/time";
import { listMyHomework } from "@/server/homework/homework";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Homework · TutorSpace" };

type Item = Awaited<ReturnType<typeof listMyHomework>>[number];

function HomeworkList({ items, empty }: { items: Item[]; empty: string }) {
  if (items.length === 0) return <p className="rounded-xl bg-band p-5 text-muted-foreground">{empty}</p>;
  return (
    <ul className="flex flex-col gap-3">
      {items.map((item) => (
        <li key={item.id}>
          <Link
            href={`/courses/${item.course.id}/homework/${item.id}`}
            className="flex flex-col gap-1 rounded-xl bg-card p-5 hover:bg-raised focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
          >
            <span className="flex flex-wrap items-center gap-2">
              <HomeworkBadge state={item.state} />
              <span className="font-bold">{item.title}</span>
            </span>
            <span className="text-muted-foreground tabular-nums">
              Due {formatDay(item.dueAt)}, {formatClock(item.dueAt)}
            </span>
            <span className="text-sm text-faint">{item.course.title}</span>
            {item.mine?.gradedAt && (
              <span className="font-semibold tabular-nums">
                {item.mine.points} of {item.maxPoints}
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

// A student's homework from every course they have paid for: still to do (soonest due first),
// handed in and waiting for a grade, and graded.
export default async function StudentHomeworkPage() {
  const items = await listMyHomework(await pageNow());
  const toDo = items.filter((item) => item.state === "to-do" || item.state === "overdue");
  const handedIn = items.filter((item) => item.state === "handed-in");
  const graded = items.filter((item) => item.state === "graded").reverse();

  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">Homework</h1>
      <section aria-labelledby="todo" className="flex max-w-2xl flex-col gap-3">
        <h2 id="todo" className="font-heading text-2xl font-bold">
          To do
        </h2>
        <HomeworkList items={toDo} empty="Nothing to do right now." />
      </section>
      <section aria-labelledby="handed-in" className="flex max-w-2xl flex-col gap-3">
        <h2 id="handed-in" className="font-heading text-2xl font-bold">
          Handed in
        </h2>
        <HomeworkList items={handedIn} empty="Nothing waiting for a grade." />
      </section>
      <section aria-labelledby="graded" className="flex max-w-2xl flex-col gap-3">
        <h2 id="graded" className="font-heading text-2xl font-bold">
          Graded
        </h2>
        <HomeworkList items={graded} empty="No grades yet." />
      </section>
    </>
  );
}
