import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/session";
import { homeFor } from "@/lib/roles";

// Sign-in and Google return here; it sends each person to their own home page.
export default function AccountPage() {
  return (
    <Suspense fallback={<p className="p-8 text-muted-foreground">Signing you in…</p>}>
      <GoToHome />
    </Suspense>
  );
}

async function GoToHome(): Promise<never> {
  const user = await getCurrentUser();
  redirect(user ? homeFor(user.role) : "/sign-in");
}