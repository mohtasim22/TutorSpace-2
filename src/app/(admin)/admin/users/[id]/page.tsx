import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { setUserStatusAction } from "@/app/(admin)/admin/actions";
import { ConfirmAction } from "@/components/admin/confirm-action";
import { Badge } from "@/components/ui/badge";
import { formatClock, formatDay } from "@/lib/time";
import { getUserForAdmin } from "@/server/admin/users";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "User · TutorSpace" };

const ROLE_LABEL = { STUDENT: "Student", TUTOR: "Tutor", ADMIN: "Admin" } as const;

// One account. Suspend signs the person out everywhere and closes every page to them; for a
// tutor, it also takes them off Find a tutor and stops new bookings. Classes students have paid
// for are listed first, so the admin can cancel them (with a full refund) before suspending.
export default async function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const now = await pageNow();
  const page = await getUserForAdmin(id, now);
  if (!page) notFound();
  const { user } = page;
  const suspended = user.status === "SUSPENDED";

  return (
    <>
      <Link href="/admin/users" className="self-start font-medium text-muted-foreground hover:text-foreground">
        ← Users
      </Link>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">{ROLE_LABEL[user.role]}</Badge>
          {suspended ? <Badge variant="destructive">Suspended</Badge> : <Badge variant="success">Active</Badge>}
        </div>
        <h1 className="text-4xl font-extrabold tracking-tight break-words">{user.name}</h1>
        <p className="text-muted-foreground break-all">{user.email}</p>
        <p className="text-sm text-faint tabular-nums">Joined {formatDay(user.createdAt)}</p>
        {user.tutorProfile && (
          <Link href={`/admin/tutors/${user.tutorProfile.id}`} className="self-start font-semibold text-primary underline-offset-4 hover:underline">
            Tutor profile: {user.tutorProfile.displayName} →
          </Link>
        )}
      </div>

      {page.upcoming.length > 0 && (
        <section aria-labelledby="upcoming-h" className="flex max-w-3xl flex-col gap-3 rounded-xl bg-warning-soft p-5">
          <h2 id="upcoming-h" className="font-heading text-xl font-bold text-warning">
            Classes still to come with students booked
          </h2>
          <p className="text-muted-foreground">
            If this tutor is suspended, these classes can&apos;t take place. Cancel the bookings first: an admin&apos;s cancel
            gives each student a full refund.
          </p>
          <ul className="flex flex-col gap-2">
            {page.upcoming.map((item) => (
              <li key={item.id}>
                <Link href={`/admin/classes/${item.id}`} className="font-semibold text-primary underline-offset-4 hover:underline">
                  {item.title}
                </Link>{" "}
                <span className="text-muted-foreground tabular-nums">
                  · {formatDay(item.startsAt)}, {formatClock(item.startsAt)} · {item.students}{" "}
                  {item.students === 1 ? "student" : "students"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {page.upcomingBookings > 0 && (
        <p className="max-w-3xl rounded-xl bg-band p-5 text-muted-foreground">
          This student has {page.upcomingBookings} paid {page.upcomingBookings === 1 ? "class" : "classes"} still to come.
          While suspended, they can&apos;t join them.
        </p>
      )}

      <section aria-label="Account status" className="flex max-w-3xl flex-col gap-3">
        {page.self ? (
          <p className="text-muted-foreground">This is your own account.</p>
        ) : user.role === "ADMIN" ? (
          <p className="text-muted-foreground">Admin accounts can&apos;t be suspended here.</p>
        ) : suspended ? (
          <ConfirmAction
            action={setUserStatusAction}
            fields={{ userId: user.id, status: "ACTIVE" }}
            label="Reactivate"
            question={`Open ${user.name}'s account again?`}
            confirmLabel="Yes, reactivate"
          />
        ) : (
          <ConfirmAction
            action={setUserStatusAction}
            fields={{ userId: user.id, status: "SUSPENDED" }}
            label="Suspend"
            question={
              user.role === "TUTOR"
                ? `Suspend ${user.name}? They are signed out everywhere, leave Find a tutor, and nobody can book their classes.`
                : `Suspend ${user.name}? They are signed out everywhere and can't open any page.`
            }
            confirmLabel="Yes, suspend"
            danger
          />
        )}
      </section>
    </>
  );
}
