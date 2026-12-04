import type { Metadata } from "next";
import Link from "next/link";
import type { TutorStatus } from "@/generated/prisma/enums";
import { formatDay } from "@/lib/time";
import { requireRole } from "@/server/auth/session";
import { countTutorProfiles, listTutorProfiles } from "@/server/admin/tutors";

export const metadata: Metadata = { title: "Tutors · TutorSpace" };

const TABS: { status: TutorStatus; label: string; empty: string }[] = [
  { status: "PENDING", label: "Waiting", empty: "No profiles are waiting for review." },
  { status: "APPROVED", label: "Approved", empty: "No tutors are approved yet." },
  { status: "REJECTED", label: "Not approved", empty: "No profiles are waiting for changes." },
];

export default async function AdminTutorsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireRole("ADMIN");
  const { status } = await searchParams;
  // Anything unknown in the address falls back to the waiting list.
  const tab = TABS.find((t) => t.status === status) ?? TABS[0];
  const [profiles, counts] = await Promise.all([listTutorProfiles(tab.status), countTutorProfiles()]);

  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">Tutors</h1>
      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.status}
            href={`/admin/tutors?status=${t.status}`}
            aria-current={t.status === tab.status ? "page" : undefined}
            className="inline-flex min-h-11 items-center gap-2 rounded-md bg-card px-3.5 font-medium text-muted-foreground hover:text-foreground aria-[current=page]:bg-raised aria-[current=page]:font-bold aria-[current=page]:text-foreground"
          >
            {t.label}
            <span className="tabular-nums">{counts[t.status]}</span>
          </Link>
        ))}
      </nav>

      {profiles.length === 0 ? (
        <p className="rounded-xl bg-card p-5 text-muted-foreground">{tab.empty}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {profiles.map((profile) => (
            <li key={profile.id}>
              <Link
                href={`/admin/tutors/${profile.id}`}
                className="flex flex-col gap-1 rounded-xl bg-card p-5 hover:bg-raised focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
              >
                <span className="font-bold">{profile.displayName}</span>
                <span className="text-muted-foreground">{profile.headline}</span>
                <span className="text-sm text-faint">
                  {profile.subjects.join(" · ")} · last saved {formatDay(profile.updatedAt)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}