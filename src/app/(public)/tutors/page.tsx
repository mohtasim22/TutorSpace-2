import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Rating } from "@/components/tutor/rating";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SUBJECTS } from "@/lib/subjects";
import { parseTutorFilters, SEARCH_LIMIT, searchTutors } from "@/server/tutors/public";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Find a tutor · TutorSpace" };

export default async function FindTutorPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = parseTutorFilters(await searchParams);
  const tutors = await searchTutors(filters, await pageNow());

  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">Find a tutor</h1>

      {/* A plain search form: the filters go in the address, so a search can be shared or bookmarked. */}
      <Form action="/tutors" className="flex max-w-3xl flex-wrap items-end gap-3">
        <div className="flex min-w-56 flex-1 flex-col gap-1.5">
          <label htmlFor="q" className="font-medium">
            Name or topic
          </label>
          <Input id="q" name="q" type="search" defaultValue={filters.q} placeholder="for example HSC Physics" />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="subject" className="font-medium">
            Subject
          </label>
          <select
            id="subject"
            name="subject"
            defaultValue={filters.subject ?? ""}
            className="h-11 rounded-lg border border-input bg-card px-3 text-base focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <option value="">All subjects</option>
            {SUBJECTS.map((subject) => (
              <option key={subject} value={subject}>
                {subject}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit">Search</Button>
      </Form>

      <p role="status" className="text-muted-foreground">
        {tutors.length === 0
          ? "No tutors match. Try another subject or fewer words."
          : tutors.length === SEARCH_LIMIT
            ? `Showing the first ${SEARCH_LIMIT} tutors. Add words or a subject to narrow it down.`
            : `${tutors.length} ${tutors.length === 1 ? "tutor" : "tutors"}`}
      </p>

      <ul className="grid gap-3 sm:grid-cols-2">
        {tutors.map((tutor) => (
          <li key={tutor.id}>
            <Link
              href={`/tutors/${tutor.id}`}
              className="flex h-full flex-col gap-1 rounded-xl bg-card p-5 hover:bg-raised focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
            >
              <span className="font-heading text-xl font-bold">{tutor.displayName}</span>
              <Rating avg={tutor.ratingAvg} count={tutor.reviewCount} />
              <span className="text-muted-foreground">{tutor.headline}</span>
              <span className="text-sm text-faint">{tutor.subjects.join(" · ")}</span>
              <span className="mt-2 text-sm font-semibold tabular-nums">
                {tutor.upcomingClasses === 0
                  ? "No upcoming classes"
                  : `${tutor.upcomingClasses} upcoming ${tutor.upcomingClasses === 1 ? "class" : "classes"}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}