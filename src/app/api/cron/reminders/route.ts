import { createHash, timingSafeEqual } from "node:crypto";
import { runRefundJobs } from "@/server/payments/refund-jobs";

// Called every few minutes by cron-job.org with "Authorization: Bearer <CRON_SECRET>".
// M3b: it moves refunds along. M7 adds the reminder emails.
export async function GET(request: Request) {
  if (!isCron(request.headers.get("authorization"))) {
    return new Response("Unauthorized", { status: 401 });
  }
  const refunds = await runRefundJobs();
  return Response.json({ refunds });
}

// The secret is compared in constant time (hashing first makes the lengths equal), so the
// answer time gives no hint about how much of a guess was right.
function isCron(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32 || !header) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}
