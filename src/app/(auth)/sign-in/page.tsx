import type { Metadata } from "next";
import { SignInForm } from "@/components/auth/sign-in-form";

export const metadata: Metadata = { title: "Sign in · TutorSpace" };

export default function SignInPage() {
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-4xl font-extrabold tracking-tight">Welcome back</h1>
        <p className="text-muted-foreground">Sign in to join your classes.</p>
      </div>
      <SignInForm />
    </>
  );
}