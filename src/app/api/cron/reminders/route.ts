import { createHash, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { runRefundJobs } from "@/server/payments/refund-jobs";
import { runReminders, sendReminderEmails } from "@/server/reminders/reminders";

// Room for the emails, which are sent after the reply (cron-job.org waits at most 30 seconds).
export const maxDuration = 120;

// Called every few minutes by cron-job.org with "Authorization: Bearer <CRON_SECRET>".
// M3b: it moves refunds along. M7: reminders (class in 30 minutes, homework due in 24 hours)
// and paid bookings become COMPLETED after their class.
export async function GET(request: Request) {
  if (!isCron(request.headers.get("authorization"))) {
    return new Response("Unauthorized", { status: 401 });
  }
  const refunds = await runRefundJobs();
  const { report, emails } = await runReminders();
  if (emails.length > 0) after(() => sendReminderEmails(emails).then(() => undefined));
  return Response.json({ refunds, reminders: report });
}

// The secret is compared in constant time (hashing first makes the lengths equal), so the
// answer time gives no hint about how much of a guess was right.
function isCron(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32 || !header) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}
