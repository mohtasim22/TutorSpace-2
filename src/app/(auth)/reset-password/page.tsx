import { Suspense } from "react";
import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

export const metadata: Metadata = {
  title: "Choose a new password · TutorSpace",
  // The address holds the reset token: never send it to another site as a referrer.
  referrer: "no-referrer",
};

export default function ResetPasswordPage() {
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-4xl font-extrabold tracking-tight">Choose a new password</h1>
        <p className="text-muted-foreground">At least 8 characters.</p>
      </div>
      {/* The form reads the token from the address, which is only known per request. */}
      <Suspense fallback={<p className="text-muted-foreground">Checking your link…</p>}>
        <ResetPasswordForm />
      </Suspense>
    </>
  );
}