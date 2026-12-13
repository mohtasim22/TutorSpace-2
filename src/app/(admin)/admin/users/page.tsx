import type { Metadata } from "next";
import Link from "next/link";
import { FilterTabs, SearchBox } from "@/components/admin/filters";
import { Badge } from "@/components/ui/badge";
import { formatDay } from "@/lib/time";
import { listUsers, readUserFilters, USERS_LIMIT } from "@/server/admin/users";
import { requireRole } from "@/server/auth/session";

export const metadata: Metadata = { title: "Users · TutorSpace" };

const ROLE_LABEL = { STUDENT: "Student", TUTOR: "Tutor", ADMIN: "Admin" } as const;

// Every account, newest first: search by name or email, filter by role. Open one to suspend it.
export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<{ q?: string; role?: string }> }) {
  await requireRole("ADMIN");
  const filters = readUserFilters(await searchParams);
  const users = await listUsers(filters);
  const href = (role: string | null) => {
    const params = new URLSearchParams();
    if (filters.q) params.set("q", filters.q);
    if (role) params.set("role", role);
    const query = params.toString();
    return `/admin/users${query ? `?${query}` : ""}`;
  };

  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">Users</h1>
      <SearchBox action="/admin/users" q={filters.q} label="Name or email" keep={filters.role ? { role: filters.role } : undefined} />
      <FilterTabs
        label="Filter by role"
        tabs={[null, "STUDENT", "TUTOR", "ADMIN"].map((role) => ({
          href: href(role),
          label: role ? `${ROLE_LABEL[role as keyof typeof ROLE_LABEL]}s` : "All",
          current: filters.role === role,
        }))}
      />
      {users.length === 0 ? (
        <p className="rounded-xl bg-card p-5 text-muted-foreground">No accounts match.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {users.map((user) => (
            <li key={user.id}>
              <Link
                href={`/admin/users/${user.id}`}
                className="flex flex-col gap-1 rounded-xl bg-card p-5 hover:bg-raised focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">{user.name}</span>
                  <Badge variant="secondary">{ROLE_LABEL[user.role]}</Badge>
                  {user.status === "SUSPENDED" && <Badge variant="destructive">Suspended</Badge>}
                </span>
                <span className="text-muted-foreground break-all">{user.email}</span>
                <span className="text-sm text-faint tabular-nums">Joined {formatDay(user.createdAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {users.length === USERS_LIMIT && (
        <p className="text-sm text-faint">Showing the newest {USERS_LIMIT}. Search to find others.</p>
      )}
    </>
  );
}
