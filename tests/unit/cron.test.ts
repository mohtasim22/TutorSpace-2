import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { runRefundJobs } = vi.hoisted(() => ({ runRefundJobs: vi.fn() }));
vi.mock("@/server/payments/refund-jobs", () => ({ runRefundJobs }));

import { GET } from "@/app/api/cron/reminders/route";

const SECRET = "a".repeat(40);
const call = (authorization?: string) =>
  GET(new Request("https://tutorspace.example/api/cron/reminders", { headers: authorization ? { authorization } : {} }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("CRON_SECRET", SECRET);
  runRefundJobs.mockResolvedValue({ flagged: 0, started: 1, checked: 2, refunded: 1 });
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/cron/reminders", () => {
  it("runs the refund jobs for the caller with the secret", async () => {
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ refunds: { flagged: 0, started: 1, checked: 2, refunded: 1 } });
  });

  it("refuses without the secret, with a wrong one, or with the secret sent another way", async () => {
    for (const header of [undefined, "Bearer wrong", SECRET, `Bearer ${SECRET}x`, `Basic ${SECRET}`]) {
      expect((await call(header)).status).toBe(401);
    }
    expect(runRefundJobs).not.toHaveBeenCalled();
  });

  it("refuses everyone when no secret (or a short one) is set on the server", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "short");
    expect((await call("Bearer short")).status).toBe(401);
    expect(runRefundJobs).not.toHaveBeenCalled();
  });
});
