import { formatClassTime } from "@/lib/time";

// Shown on a booking whose class has a different time from the one the student booked.
export function TimeChangedNote({ agreedStartsAt, agreedEndsAt, paid }: { agreedStartsAt: Date; agreedEndsAt: Date; paid: boolean }) {
  return (
    <p className="rounded-lg bg-warning-soft p-3 text-sm text-warning">
      The tutor changed this class&apos;s time. You booked it for{" "}
      <span className="tabular-nums">{formatClassTime(agreedStartsAt, agreedEndsAt)}</span>.
      {paid ? " You can cancel for a full refund until it starts." : " Check the new time before you pay."}
    </p>
  );
}
