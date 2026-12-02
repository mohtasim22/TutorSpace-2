"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export function ResetPasswordForm() {
  // The emailed link brings people here with ?token=..., or ?error=INVALID_TOKEN
  // when the link is wrong, already used, or older than 1 hour.
  const params = useSearchParams();
  const token = params.get("token");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!token || params.get("error")) {
    return (
      <div className="flex flex-col gap-4 rounded-xl bg-card p-5">
        <p className="font-semibold">This link no longer works</p>
        <p className="text-muted-foreground">
          Reset links work once, for 1 hour. Ask for a new one.
        </p>
        <Link href="/forgot-password" className="font-semibold text-primary hover:underline">
          Send a new link
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="flex flex-col gap-4 rounded-xl bg-card p-5">
        <p className="font-semibold">Password changed</p>
        <p className="text-muted-foreground">
          You have been signed out on every device. Sign in with your new password.
        </p>
        <Button asChild size="lg">
          <Link href="/sign-in">Sign in</Link>
        </Button>
      </div>
    );
  }

  async function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const newPassword = String(form.get("password"));
    if (newPassword !== String(form.get("confirm"))) {
      setError("The two passwords are not the same.");
      return;
    }
    setPending(true);
    const { error } = await authClient.resetPassword({ newPassword, token: token ?? "" });
    setPending(false);
    if (error) {
      setError(
        error.code === "INVALID_TOKEN"
          ? "This link no longer works. Ask for a new one."
          : (error.message ?? "Could not change your password. Please try again."),
      );
      return;
    }
    setDone(true);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <Field>
        <FieldLabel htmlFor="password">New password</FieldLabel>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="confirm">Type it again</FieldLabel>
        <Input
          id="confirm"
          name="confirm"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
        />
      </Field>

      {error && <FieldError>{error}</FieldError>}

      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Saving…" : "Save new password"}
      </Button>
    </form>
  );
}