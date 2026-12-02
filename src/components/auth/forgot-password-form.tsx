"use client";

import { useState } from "react";
import Link from "next/link";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export function ForgotPasswordForm() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const form = new FormData(event.currentTarget);
    const { error } = await authClient.requestPasswordReset({
      email: String(form.get("email")),
      redirectTo: "/reset-password",
    });
    setPending(false);
    if (error) {
      setError(
        error.status === 429
          ? "Too many requests. Wait a minute and try again."
          : (error.message ?? "Could not send the email. Please try again."),
      );
      return;
    }
    setSent(true);
  }

  if (sent) {
    // The same words whether or not the address has an account, so nobody can
    // use this page to find out who is registered.
    return (
      <div className="flex flex-col gap-4 rounded-xl bg-card p-5">
        <p className="font-semibold">Check your email</p>
        <p className="text-muted-foreground">
          If an account uses that address, we have sent a link to choose a new password. It works
          for 1 hour. Check your spam folder too.
        </p>
        <Link href="/sign-in" className="font-semibold text-primary hover:underline">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <Field>
        <FieldLabel htmlFor="email">Email</FieldLabel>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </Field>

      {error && <FieldError>{error}</FieldError>}

      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Sending…" : "Email me a link"}
      </Button>
      <p className="text-center text-muted-foreground">
        Remembered it?{" "}
        <Link href="/sign-in" className="font-semibold text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}