import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { CancelBookingForm } from "@/components/booking/cancel-booking-form";
import { CancelNote } from "@/components/booking/cancel-note";
import { ClassForm } from "@/components/tutor/class-form";
import { DeleteClassForm } from "@/components/tutor/delete-class-form";
import { toDhakaInput } from "@/lib/time";
import { requireRole } from "@/server/auth/session";
import { getMyClass, listClassBookings } from "@/server/classes/classes";
import { hasStarted } from "@/server/classes/rules";
import { getMyTutorProfile } from "@/server/tutors/profile";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Edit class · TutorSpace" };

export default async function EditClassPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("TUTOR");
  const { id } = await params;
  const { cancelled } = await searchParams;
  const [item, profile, bookings] = await Promise.all([getMyClass(id), getMyTutorProfile(), listClassBookings(id)]);
  if (!item) notFound();
  const now = await pageNow();
  // A started class is locked (the server refuses changes too).
  if (profile?.status !== "APPROVED" || hasStarted(item.startsAt, now)) redirect(`/tutor/courses/${item.courseId}`);
  const minutes = Math.round((item.endsAt.getTime() - item.startsAt.getTime()) / 60_000);

  return (
    <>
      <CancelNote value={cancelled} />
      <h1 className="text-4xl font-extrabold tracking-tight">Edit class</h1>
      {bookings.length > 0 && (
        <p className="max-w-2xl rounded-xl bg-warning-soft p-5 text-warning">
          {bookings.length === 1 ? "1 student has" : `${bookings.length} students have`} booked. If you change the time or
          length, they are told and can cancel for a full refund. The class can&apos;t be moved earlier to a time less
          than 24 hours from now.
        </p>
      )}
      <ClassForm
        courseId={item.courseId}
        classId={item.id}
        minStart={toDhakaInput(now)}
        initial={{
          title: item.title,
          description: item.description ?? "",
          startsAt: toDhakaInput(item.startsAt),
          durationMinutes: String(minutes),
          capacity: String(item.capacity),
          priceBdt: String(item.priceBdt),
        }}
      />
      <section aria-labelledby="booked" className="flex max-w-2xl flex-col gap-3">
        <h2 id="booked" className="font-heading text-2xl font-bold">
          Booked students
        </h2>
        {bookings.length === 0 ? (
          <p className="rounded-xl bg-card p-5 text-muted-foreground">No paid seats yet.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {bookings.map((booking) => (
              <li key={booking.id} className="flex flex-col gap-2 rounded-xl bg-card p-5">
                <span className="font-bold">{booking.student.name}</span>
                <CancelBookingForm
                  who="tutor"
                  bookingId={booking.id}
                  studentName={booking.student.name}
                  amountBdt={booking.priceBdt}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
      <DeleteClassForm classId={item.id} />
    </>
  );
}