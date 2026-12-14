import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { greeting } from "@/lib/time";
import { requireRole } from "@/server/auth/session";
import { pageNow } from "@/server/time";
import { countPaymentsToCheck } from "@/server/admin/payments";
import { listServices } from "@/server/admin/services";
import { countUsersByRole } from "@/server/admin/stats";
import { countTutorProfiles } from "@/server/admin/tutors";

export const metadata: Metadata = { title: "Admin · TutorSpace" };

export default async function AdminHomePage() {
  const user = await requireRole("ADMIN");
  const [counts, toCheck, tutors, services] = await Promise.all([
    countUsersByRole(),
    countPaymentsToCheck(),
    countTutorProfiles(),
    listServices(),
  ]);
  const tiles = [
    { label: "Students", value: counts.students, href: "/admin/users?role=STUDENT" },
    { label: "Tutors", value: counts.tutors, href: "/admin/users?role=TUTOR" },
    { label: "Admins", value: counts.admins, href: "/admin/users?role=ADMIN" },
  ];
  const todo = [
    tutors.PENDING > 0 && { href: "/admin/tutors", text: `${tutors.PENDING} tutor ${tutors.PENDING === 1 ? "profile waits" : "profiles wait"} for review` },
    toCheck > 0 && { href: "/admin/payments", text: `${toCheck} ${toCheck === 1 ? "payment needs" : "payments need"} checking` },
  ].filter((item): item is { href: string; text: string } => !!item);

  return (
    <>
      <h1 className="text-4xl font-extrabold tracking-tight">
        {greeting(await pageNow())}, {user.name.split(" ")[0]}.
      </h1>
      {todo.length > 0 && (
        <ul aria-label="To do" className="flex flex-col gap-2">
          {todo.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="font-semibold text-warning underline-offset-4 hover:underline">
                {item.text} →
              </Link>
            </li>
          ))}
        </ul>
      )}
      <section aria-label="Accounts" className="grid grid-cols-3 gap-2 sm:gap-4">
        {tiles.map((tile) => (
          <Link
            key={tile.label}
            href={tile.href}
            className="flex min-w-0 flex-col gap-1 rounded-xl bg-card p-3 hover:bg-raised sm:p-5 focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
          >
            <span className="truncate text-sm text-muted-foreground sm:text-base">{tile.label}</span>
            <span className="font-heading text-3xl font-bold tabular-nums sm:text-4xl">{tile.value}</span>
          </Link>
        ))}
      </section>
      <section aria-labelledby="services-h" className="flex max-w-3xl flex-col gap-3">
        <h2 id="services-h" className="font-heading text-2xl font-bold">
          Services
        </h2>
        <p className="text-muted-foreground">
          Which outside services this server is set up for. A missing one turns off only its own feature, which says so on
          its page; add the setting on Vercel and redeploy to turn it on.
        </p>
        <ul className="flex flex-col gap-2">
          {services.map((service) => (
            <li key={service.name} className="flex flex-col gap-1 rounded-xl bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
              <span>
                <span className="font-bold">{service.name}</span>{" "}
                <span className="text-muted-foreground">· {service.what}</span>
              </span>
              {service.ready ? (
                <Badge variant="success">Set up</Badge>
              ) : (
                <span className="flex flex-col items-start gap-1 sm:items-end">
                  <Badge variant="warning">Not set up</Badge>
                  <span className="text-sm break-all text-faint">Needs {service.missing}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
