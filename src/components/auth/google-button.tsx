"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { afterSignIn } from "@/lib/return-to";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";

type Props = { mode: "sign-in" } | { mode: "sign-up"; role: "STUDENT" | "TUTOR" };

// Better Auth sends people back with ?error=<code> when Google sign-in fails.
// Anyone can type that address, so we show our own fixed words, never the URL's text.
const MESSAGES: Record<string, string> = {
  signup_disabled: "No TutorSpace account uses this Google address yet. Create an account first.",
  account_not_linked:
    "This email already has a password account. Sign in with your email and password.",
  access_denied: "Google sign-in was cancelled.",
  role_not_allowed: "You can sign up as a student or a tutor.",
};

export function GoogleButton(props: Props) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function continueWithGoogle() {
    setError(null);
    setPending(true);
    const { error } = await authClient.signIn.social({
      provider: "google",
      callbackURL: afterSignIn(window.location.search),
      errorCallbackURL: props.mode === "sign-up" ? "/sign-up" : "/sign-in",
      // New Google accounts are only made from the sign-up page, carrying the chosen role.
      // The server checks that role again (src/lib/auth.ts), so a changed value is refused.
      ...(props.mode === "sign-up"
        ? { requestSignUp: true, additionalData: { role: props.role } }
        : {}),
    });
    // On success the browser is already on its way to Google; we only stay here on an error.
    if (error) {
      setPending(false);
      setError(error.message ?? "Could not reach Google. Please try again.");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Button
        type="button"
        variant="secondary"
        size="lg"
        disabled={pending}
        onClick={continueWithGoogle}
      >
        {pending ? "Opening Google…" : "Continue with Google"}
      </Button>
      {error && <FieldError>{error}</FieldError>}
      <Suspense fallback={null}>
        <GoogleReturnError />
      </Suspense>
    </div>
  );
}

function GoogleReturnError() {
  const code = useSearchParams().get("error");
  if (!code) return null;
  return <FieldError>{MESSAGES[code] ?? "Google sign-in did not work. Please try again."}</FieldError>;
}