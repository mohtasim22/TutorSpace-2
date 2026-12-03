import type { Metadata } from "next";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { greeting } from "@/lib/time";
import { requireRole } from "@/server/auth/session";

export const metadata: Metadata = { title: "Home · TutorSpace" };

export default async function TutorHomePage() {
  // The layout checks too, but every page checks for itself (see the student home).
  const user = await requireRole("TUTOR");
  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">
        {greeting()}, {user.name.split(" ")[0]}.
      </h1>
      <Empty className="bg-card">
        <EmptyHeader>
          <EmptyTitle className="text-xl font-bold">No classes yet</EmptyTitle>
          <EmptyDescription className="text-base">
            Classes you create will show here, with how many seats are taken.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    </>
  );
}