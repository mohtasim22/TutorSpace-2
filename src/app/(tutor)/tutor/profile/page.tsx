import type { Metadata } from "next";
import { TutorProfileForm } from "@/components/tutor/profile-form";
import { TutorStatusCard } from "@/components/tutor/status-card";
import { requireRole } from "@/server/auth/session";
import { getMyTutorProfile } from "@/server/tutors/profile";

export const metadata: Metadata = { title: "Your profile · TutorSpace" };

export default async function TutorProfilePage() {
  await requireRole("TUTOR");
  const profile = await getMyTutorProfile();
  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">Your profile</h1>
      <TutorStatusCard status={profile?.status ?? null} reviewNote={profile?.reviewNote} />
      <TutorProfileForm
        isNew={!profile}
        initial={{
          displayName: profile?.displayName ?? "",
          headline: profile?.headline ?? "",
          bio: profile?.bio ?? "",
          qualification: profile?.qualification ?? "",
          subjects: profile?.subjects ?? [],
        }}
      />
    </>
  );
}