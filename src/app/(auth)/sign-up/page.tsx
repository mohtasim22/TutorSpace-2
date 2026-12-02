import type { Metadata } from "next";
import { SignUpForm } from "@/components/auth/sign-up-form";

export const metadata: Metadata = { title: "Create an account · TutorSpace" };

export default function SignUpPage() {
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-4xl font-extrabold tracking-tight">Join TutorSpace</h1>
        <p className="text-muted-foreground">Learn live, or teach live. It takes a minute.</p>
      </div>
      <SignUpForm />
    </>
  );
}