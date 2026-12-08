import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { confirmPayment } = vi.hoisted(() => ({ confirmPayment: vi.fn() }));
vi.mock("@/server/payments/confirm", () => ({ confirmPayment }));

import { POST } from "@/app/api/payments/ipn/route";

const ipn = (fields: Record<string, string>) =>
  new NextRequest("https://tutorspace.example/api/payments/ipn", { method: "POST", body: new URLSearchParams(fields) });

beforeEach(() => {
  vi.clearAllMocks();
  confirmPayment.mockResolvedValue({ outcome: "CONFIRMED", classId: "class1" });
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("POST /api/payments/ipn", () => {
  it("passes only the val_id to the one confirm function", async () => {
    const response = await POST(ipn({ val_id: "val1", tran_id: "TS1", status: "VALID", amount: "1" }));
    expect(confirmPayment).toHaveBeenCalledWith("val1");
    expect(response.status).toBe(200);
  });

  it("answers the same plain OK whatever happened, so a caller learns nothing", async () => {
    confirmPayment.mockResolvedValue({ outcome: "UNKNOWN", classId: null });
    expect(await (await POST(ipn({ val_id: "made-up" }))).text()).toBe("OK");
    expect(await (await POST(ipn({ status: "FAILED" }))).text()).toBe("OK");
    expect(confirmPayment).toHaveBeenCalledTimes(1);
  });
});
