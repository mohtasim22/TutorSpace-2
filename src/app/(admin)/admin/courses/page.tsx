import type { Metadata } from "next";
import Link from "next/link";
import { FilterTabs, SearchBox } from "@/components/admin/filters";
import { Badge } from "@/components/ui/badge";
import { COURSES_LIMIT, listCoursesForAdmin } from "@/server/admin/courses";
import { requireRole } from "@/server/auth/session";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Courses · TutorSpace" };

// Every course on the site with its tutor; open one to see its classes and who booked.
export default async function AdminCoursesPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  await requireRole("ADMIN");
  const now = await pageNow();
  const params = await searchParams;
  const q = (params.q ?? "").trim().slice(0, 100);
  const status = params.status === "ACTIVE" || params.status === "ARCHIVED" ? params.status : null;
  const courses = await listCoursesForAdmin(q, status, now);
  const href = (s: string | null) => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (s) query.set("status", s);
    const text = query.toString();
    return `/admin/courses${text ? `?${text}` : ""}`;
  };

  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">Courses</h1>
      <SearchBox action="/admin/courses" q={q} label="Course or tutor" keep={status ? { status } : undefined} />
      <FilterTabs
        label="Filter by status"
        tabs={[
          { href: href(null), label: "All", current: status === null },
          { href: href("ACTIVE"), label: "Active", current: status === "ACTIVE" },
          { href: href("ARCHIVED"), label: "Archived", current: status === "ARCHIVED" },
        ]}
      />
      {courses.length === 0 ? (
        <p className="rounded-xl bg-card p-5 text-muted-foreground">No courses match.</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {courses.map((course) => (
            <li key={course.id}>
              <Link
                href={`/admin/courses/${course.id}`}
                className="flex h-full flex-col gap-1 rounded-xl bg-card p-5 hover:bg-raised focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
              >
                <span className="flex flex-wrap items-center gap-2">
                  {course.status === "ARCHIVED" && <Badge variant="secondary">Archived</Badge>}
                  {course.tutor.user.status === "SUSPENDED" && <Badge variant="destructive">Tutor suspended</Badge>}
                  <span className="font-bold">{course.title}</span>
                </span>
                <span className="text-muted-foreground">
                  {course.tutor.displayName} · {course.subject}
                </span>
                <span className="text-sm text-faint tabular-nums">
                  {course.upcomingClasses} {course.upcomingClasses === 1 ? "class" : "classes"} to come
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {courses.length === COURSES_LIMIT && <p className="text-sm text-faint">Showing {COURSES_LIMIT}. Search to find others.</p>}
    </>
  );
}
