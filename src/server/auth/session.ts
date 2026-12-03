import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { homeFor, type Role } from "@/lib/roles";

// The signed-in person, read from the session cookie on the server.
// cache() makes it one database read per request, however many places ask.
export const getCurrentUser = cache(async () => {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user ?? null;
});

// The page guard. Every private page, and later every server action, calls this
// first. It never trusts the browser: the role comes from the database.
export async function requireRole(role: Role) {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (user.status !== "ACTIVE") redirect("/suspended");
  if (user.role !== role) redirect(homeFor(user.role)); // signed in, wrong area: go to your own
  return user;
}