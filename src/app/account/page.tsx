import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/session";
import { homeFor } from "@/lib/roles";
import { safeReturnPath } from "@/lib/return-to";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// Sign-in and Google return here. It sends each person back to the page they came from
// (?next=, a path on this site only), or else to their own home page.
export default function AccountPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<p className="p-8 text-muted-foreground">Signing you in…</p>}>
      <GoOn searchParams={searchParams} />
    </Suspense>
  );
}

async function GoOn({ searchParams }: { searchParams: SearchParams }): Promise<never> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  const { next } = await searchParams;
  // A suspended account always goes home, where the guard explains.
  const back = user.status === "ACTIVE" ? safeReturnPath(typeof next === "string" ? next : null) : null;
  redirect(back ?? homeFor(user.role));
}
