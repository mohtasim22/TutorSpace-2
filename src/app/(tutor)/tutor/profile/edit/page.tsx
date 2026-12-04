import type { Metadata } from "next";
import { TutorProfileForm } from "@/components/tutor/profile-form";
import { TutorStatusCard } from "@/components/tutor/status-card";
import { requireRole } from "@/server/auth/session";
import { getMyTutorProfile } from "@/server/tutors/profile";

export const metadata: Metadata = { title: "Edit your profile · TutorSpace" };

export default async function EditTutorProfilePage() {
  await requireRole("TUTOR");
  const profile = await getMyTutorProfile();
  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">{profile ? "Edit your profile" : "Write your profile"}</h1>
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