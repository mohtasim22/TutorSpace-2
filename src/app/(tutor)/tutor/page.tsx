import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { TutorStatusCard } from "@/components/tutor/status-card";
import { greeting } from "@/lib/time";
import { requireRole } from "@/server/auth/session";
import { getMyTutorProfile } from "@/server/tutors/profile";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Home · TutorSpace" };

export default async function TutorHomePage() {
  // The layout checks too, but every page checks for itself (see the student home).
  const user = await requireRole("TUTOR");
  const profile = await getMyTutorProfile();
  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">
        {greeting(await pageNow())}, {user.name.split(" ")[0]}.
      </h1>
      <TutorStatusCard
        status={profile?.status ?? null}
        reviewNote={profile?.reviewNote}
      />
      <div>
        <Button asChild size="lg" variant={profile ? "secondary" : "default"}>
          <Link href={profile ? "/tutor/profile" : "/tutor/profile/edit"}>
            {profile ? "See your profile" : "Write your profile"}
          </Link>
        </Button>
      </div>
    </>
  );
}
