"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { GoogleButton } from "@/components/auth/google-button";
import { OrDivider } from "@/components/auth/or-divider";

type Role = "STUDENT" | "TUTOR";

const roles: { value: Role; title: string; hint: string }[] = [
  {
    value: "STUDENT",
    title: "I want to learn",
    hint: "Book seats in live classes",
  },
  {
    value: "TUTOR",
    title: "I want to teach",
    hint: "Run classes and set the room limit",
  },
];

// The address does not change while the form is open, so there is nothing to listen to.
const noChanges = () => () => {};

export function SignUpForm() {
  const router = useRouter();
  // "Apply to teach" links here with ?role=TUTOR, which starts with "I want to teach" chosen.
  // The address is read in the browser (on the server: none), so the page itself stays
  // fixed and shows no loading screen before the form. A click on a choice wins.
  const fromLink = useSyncExternalStore(noChanges, () => new URLSearchParams(window.location.search).get("role"), () => null);
  const [chosen, setRole] = useState<Role | null>(null);
  const role: Role = chosen ?? (fromLink === "TUTOR" ? "TUTOR" : "STUDENT");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const form = new FormData(event.currentTarget);
    const { error } = await authClient.signUp.email({
      name: String(form.get("name")),
      email: String(form.get("email")),
      password: String(form.get("password")),
      role,
    });
    setPending(false);
    if (error) {
      setError(
        error.message ?? "Could not create your account. Please try again.",
      );
      return;
    }
    router.push("/account");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold">Who are you?</legend>
        {roles.map((r) => (
          <label
            key={r.value}
            className="flex min-h-11 cursor-pointer flex-col gap-0.5 rounded-xl bg-card p-4 ring-2 ring-transparent has-checked:ring-primary"
          >
            <input
              type="radio"
              name="role"
              value={r.value}
              checked={role === r.value}
              onChange={() => setRole(r.value)}
              className="sr-only"
            />
            <span className="font-bold">{r.title}</span>
            <span className="text-sm text-muted-foreground">{r.hint}</span>
          </label>
        ))}
      </fieldset>
      <GoogleButton mode="sign-up" role={role} />
      <OrDivider>or sign up with your email</OrDivider>
      <Field>
        <FieldLabel htmlFor="name">Full name</FieldLabel>
        <Input id="name" name="name" autoComplete="name" required />
      </Field>
      <Field>
        <FieldLabel htmlFor="email">Email</FieldLabel>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="password">Password</FieldLabel>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
        />
      </Field>

      {error && <FieldError>{error}</FieldError>}

      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Creating your account…" : "Create account"}
      </Button>
      <p className="text-center text-muted-foreground">
        Already have an account?{" "}
        <Link
          href="/sign-in"
          className="font-semibold text-primary hover:underline"
        >
          Sign in
        </Link>
      </p>
    </form>
  );
}
