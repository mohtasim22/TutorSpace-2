import type { Metadata } from "next";
import { SignOutButton } from "@/components/auth/sign-out-button";

export const metadata: Metadata = { title: "Account paused · TutorSpace" };

// requireRole() sends a suspended account here instead of into any page.
export default function SuspendedPage() {
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-4xl font-extrabold tracking-tight">Your account is paused</h1>
        <p className="text-muted-foreground">
          An admin has suspended this account, so its pages are closed. If you think this is a
          mistake, reply to any TutorSpace email and we will look into it.
        </p>
      </div>
      <div>
        <SignOutButton />
      </div>
    </>
  );
}