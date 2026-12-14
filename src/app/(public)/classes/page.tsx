import type { Metadata } from "next";
import Form from "next/form";
import { ClassTile } from "@/components/classes/class-tile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SUBJECTS } from "@/lib/subjects";
import { BROWSE_LIMIT, browseClasses, parseClassFilters } from "@/server/classes/browse";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Classes · TutorSpace" };

const selectClass =
  "h-11 rounded-lg border border-input bg-card px-3 text-base focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";

// Every class anyone can book, soonest first, with search and filters in the address.
export default async function ClassesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = parseClassFilters(await searchParams);
  const classes = await browseClasses(filters, await pageNow());

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-4xl font-extrabold tracking-tight">Classes</h1>
        <p className="text-muted-foreground">Every class you can book, soonest first. Times are in Bangladesh time.</p>
      </div>

      <Form action="/classes" className="flex max-w-4xl flex-wrap items-end gap-3">
        <div className="flex min-w-56 flex-1 flex-col gap-1.5">
          <label htmlFor="q" className="font-medium">
            Topic or tutor
          </label>
          <Input id="q" name="q" type="search" defaultValue={filters.q} placeholder="for example waves" />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="subject" className="font-medium">
            Subject
          </label>
          <select id="subject" name="subject" defaultValue={filters.subject ?? ""} className={selectClass}>
            <option value="">All subjects</option>
            {SUBJECTS.map((subject) => (
              <option key={subject} value={subject}>
                {subject}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="when" className="font-medium">
            When
          </label>
          <select id="when" name="when" defaultValue={filters.when} className={selectClass}>
            <option value="any">Any time</option>
            <option value="today">Today</option>
            <option value="week">Next 7 days</option>
          </select>
        </div>
        <Button type="submit">Search</Button>
      </Form>

      <p role="status" className="text-muted-foreground">
        {classes.length === 0
          ? "No classes match. Try another subject, a longer time, or fewer words."
          : classes.length === BROWSE_LIMIT
            ? `Showing the first ${BROWSE_LIMIT} classes. Add a subject or words to narrow it down.`
            : `${classes.length} ${classes.length === 1 ? "class" : "classes"}`}
      </p>

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {classes.map((item) => (
          <li key={item.id}>
            <ClassTile item={item} />
          </li>
        ))}
      </ul>
    </>
  );
}
