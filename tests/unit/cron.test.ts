import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { runRefundJobs } = vi.hoisted(() => ({ runRefundJobs: vi.fn() }));
const reminders = vi.hoisted(() => ({ runReminders: vi.fn(), sendReminderEmails: vi.fn() }));
const next = vi.hoisted(() => ({ after: vi.fn() }));
vi.mock("@/server/payments/refund-jobs", () => ({ runRefundJobs }));
vi.mock("@/server/reminders/reminders", () => reminders);
vi.mock("next/server", () => next);

import { GET } from "@/app/api/cron/reminders/route";

const SECRET = "a".repeat(40);
const call = (authorization?: string) =>
  GET(new Request("https://tutorspace.example/api/cron/reminders", { headers: authorization ? { authorization } : {} }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("CRON_SECRET", SECRET);
  runRefundJobs.mockResolvedValue({ flagged: 0, started: 1, checked: 2, refunded: 1 });
  reminders.runReminders.mockResolvedValue({ report, emails: [] });
  reminders.sendReminderEmails.mockResolvedValue({ sent: 1, failed: 0 });
});
const report = { classes: 1, homework: 0, notified: 3, emails: 0, completed: 2, expired: 1 };
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/cron/reminders", () => {
  it("runs the refund jobs and the reminders for the caller with the secret", async () => {
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ refunds: { flagged: 0, started: 1, checked: 2, refunded: 1 }, reminders: report });
    expect(next.after).not.toHaveBeenCalled(); // no emails to send
  });

  it("sends the reminder emails after the reply, so cron-job.org isn't kept waiting", async () => {
    const emails = [{ to: "s@example.com", subject: "s", text: "t", html: "h" }];
    reminders.runReminders.mockResolvedValue({ report: { ...report, emails: 1 }, emails });
    await call(`Bearer ${SECRET}`);
    expect(reminders.sendReminderEmails).not.toHaveBeenCalled();
    await next.after.mock.calls[0][0]();
    expect(reminders.sendReminderEmails).toHaveBeenCalledWith(emails);
  });

  it("refuses without the secret, with a wrong one, or with the secret sent another way", async () => {
    for (const header of [undefined, "Bearer wrong", SECRET, `Bearer ${SECRET}x`, `Basic ${SECRET}`]) {
      expect((await call(header)).status).toBe(401);
    }
    expect(runRefundJobs).not.toHaveBeenCalled();
    expect(reminders.runReminders).not.toHaveBeenCalled();
  });

  it("refuses everyone when no secret (or a short one) is set on the server", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "short");
    expect((await call("Bearer short")).status).toBe(401);
    expect(runRefundJobs).not.toHaveBeenCalled();
  });
});
