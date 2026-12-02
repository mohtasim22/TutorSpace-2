import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const metadata: Metadata = { title: "Forgot password · TutorSpace" };

export default function ForgotPasswordPage() {
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-4xl font-extrabold tracking-tight">Forgot your password?</h1>
        <p className="text-muted-foreground">
          Type your email and we will send you a link to choose a new one.
        </p>
      </div>
      <ForgotPasswordForm />
    </>
  );
}