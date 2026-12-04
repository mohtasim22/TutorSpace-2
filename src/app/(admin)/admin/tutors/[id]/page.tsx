import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TutorReviewForm } from "@/components/admin/tutor-review-form";
import { Badge } from "@/components/ui/badge";
import type { TutorStatus } from "@/generated/prisma/enums";
import { formatClock, formatDay } from "@/lib/time";
import { requireRole } from "@/server/auth/session";
import { getTutorProfileForReview } from "@/server/admin/tutors";

export const metadata: Metadata = { title: "Review tutor · TutorSpace" };

const BADGE: Record<TutorStatus, { label: string; variant: "warning" | "success" | "destructive" }> = {
  PENDING: { label: "Waiting for review", variant: "warning" },
  APPROVED: { label: "Approved", variant: "success" },
  REJECTED: { label: "Not approved", variant: "destructive" },
};

export default async function ReviewTutorPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("ADMIN");
  const { id } = await params;
  const profile = await getTutorProfileForReview(id);
  if (!profile) notFound();
  const badge = BADGE[profile.status];

  return (
    <>
      <Link href="/admin/tutors" className="self-start font-medium text-muted-foreground hover:text-foreground">
        ← All tutors
      </Link>
      <div className="flex flex-col gap-2">
        <Badge variant={badge.variant}>{badge.label}</Badge>
        <h1 className="text-4xl font-extrabold tracking-tight">{profile.displayName}</h1>
        <p className="text-lg text-muted-foreground">{profile.headline}</p>
      </div>

      <dl className="flex max-w-2xl flex-col gap-4 rounded-xl bg-card p-5">
        <div>
          <dt className="text-sm text-faint">Qualification</dt>
          <dd>{profile.qualification}</dd>
        </div>
        <div>
          <dt className="text-sm text-faint">Subjects</dt>
          <dd>{profile.subjects.join(" · ")}</dd>
        </div>
        <div>
          <dt className="text-sm text-faint">About</dt>
          <dd className="whitespace-pre-line">{profile.bio}</dd>
        </div>
        <div>
          <dt className="text-sm text-faint">Last saved</dt>
          <dd className="tabular-nums">
            {formatDay(profile.updatedAt)} · {formatClock(profile.updatedAt)}
          </dd>
        </div>
        {profile.status === "REJECTED" && profile.reviewNote && (
          <div>
            <dt className="text-sm text-faint">Reason given</dt>
            <dd className="whitespace-pre-line">{profile.reviewNote}</dd>
          </div>
        )}
      </dl>

      <TutorReviewForm profileId={profile.id} status={profile.status} seenAt={profile.updatedAt.toISOString()} />
    </>
  );
}