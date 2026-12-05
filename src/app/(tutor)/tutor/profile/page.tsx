import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TutorProfileView } from "@/components/tutor/profile-view";
import { TutorStatusCard } from "@/components/tutor/status-card";
import { Button } from "@/components/ui/button";
import { requireRole } from "@/server/auth/session";
import { getMyTutorProfile } from "@/server/tutors/profile";

export const metadata: Metadata = { title: "Your profile · TutorSpace" };

export default async function TutorProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  await requireRole("TUTOR");
  const profile = await getMyTutorProfile();
  // Nothing to show yet: go straight to the form.
  if (!profile) redirect("/tutor/profile/edit");
  const { saved } = await searchParams;

  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">Your profile</h1>
      {saved === "1" && (
        <p role="status" className="font-semibold text-success">
          Profile saved.
        </p>
      )}
      <TutorStatusCard
        status={profile.status}
        reviewNote={profile.reviewNote}
      />
      <TutorProfileView profile={profile} />
      <div className="flex flex-wrap gap-3">
        <Button asChild size="lg">
          <Link href="/tutor/profile/edit">Edit profile</Link>
        </Button>
        {profile.status === "APPROVED" && (
          <Button asChild size="lg" variant="secondary">
            <Link href={`/tutors/${profile.id}`}>See your public page</Link>
          </Button>
        )}
      </div>
    </>
  );
}
