import type { Metadata } from "next";
import Link from "next/link";
import { greeting } from "@/lib/time";
import { requireRole } from "@/server/auth/session";
import { pageNow } from "@/server/time";
import { countPaymentsToCheck } from "@/server/admin/payments";
import { countUsersByRole } from "@/server/admin/stats";

export const metadata: Metadata = { title: "Admin · TutorSpace" };

export default async function AdminHomePage() {
  const user = await requireRole("ADMIN");
  const [counts, toCheck] = await Promise.all([countUsersByRole(), countPaymentsToCheck()]);
  const tiles = [
    { label: "Students", value: counts.students },
    { label: "Tutors", value: counts.tutors },
    { label: "Admins", value: counts.admins },
  ];
  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">
        {greeting(await pageNow())}, {user.name.split(" ")[0]}.
      </h1>
      <section aria-label="Accounts" className="grid gap-4 sm:grid-cols-3">
        {tiles.map((tile) => (
          <div key={tile.label} className="flex flex-col gap-1 rounded-xl bg-card p-5">
            <span className="text-muted-foreground">{tile.label}</span>
            <span className="font-heading text-4xl font-bold tabular-nums">{tile.value}</span>
          </div>
        ))}
      </section>
      {toCheck > 0 && (
        <Link href="/admin/payments" className="self-start font-semibold text-warning underline-offset-4 hover:underline">
          {toCheck === 1 ? "1 payment needs" : `${toCheck} payments need`} checking →
        </Link>
      )}
    </>
  );
}