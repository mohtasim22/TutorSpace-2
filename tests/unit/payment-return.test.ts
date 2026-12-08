import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Stand-ins: the database may only be read here; confirming is the confirm function's job.
const db = vi.hoisted(() => ({ payment: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() } }));
const { confirmPayment } = vi.hoisted(() => ({ confirmPayment: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/payments/confirm", () => ({ confirmPayment }));

import { POST } from "@/app/api/payments/return/route";

function gatewayPost(result: string, fields: Record<string, string>) {
  return new NextRequest(`https://tutorspace.example/api/payments/return?result=${result}`, {
    method: "POST",
    body: new URLSearchParams(fields),
  });
}
const location = async (request: NextRequest) => (await POST(request)).headers.get("location");

beforeEach(() => {
  vi.clearAllMocks();
  db.payment.findUnique.mockResolvedValue({ status: "PAID", booking: { classId: "class1" } });
  confirmPayment.mockResolvedValue({ outcome: "CONFIRMED", classId: "class1" });
});

describe("POST /api/payments/return", () => {
  it("after a payment, confirms through the one confirm function (val_id only), then shows the class with a 303", async () => {
    const response = await POST(gatewayPost("success", { tran_id: "TS123", val_id: "val1", status: "VALID", amount: "1" }));
    expect(response.status).toBe(303);
    expect(confirmPayment).toHaveBeenCalledWith("val1");
    expect(response.headers.get("location")).toBe("https://tutorspace.example/classes/class1?payment=paid");
    expect(db.payment.update).not.toHaveBeenCalled();
    expect(db.payment.updateMany).not.toHaveBeenCalled();
  });

  it("tells the student what really happened to the payment", async () => {
    for (const [status, note] of [["STARTED", "checking"], ["PAID_NO_SEAT", "no-seat"], ["RISKY", "review"]]) {
      db.payment.findUnique.mockResolvedValue({ status, booking: { classId: "class1" } });
      expect(await location(gatewayPost("success", { tran_id: "TS123", val_id: "val1" }))).toBe(
        `https://tutorspace.example/classes/class1?payment=${note}`,
      );
    }
  });

  it("a failed or cancelled payment changes nothing", async () => {
    for (const result of ["fail", "cancel", "anything"]) {
      expect(await location(gatewayPost(result, { tran_id: "TS123", val_id: "val1" }))).toBe(
        "https://tutorspace.example/classes/class1?payment=not-completed",
      );
    }
    expect(confirmPayment).not.toHaveBeenCalled();
  });

  it("goes to the student's home for an unknown, missing or over-long tran_id", async () => {
    db.payment.findUnique.mockResolvedValue(null);
    expect(await location(gatewayPost("fail", { tran_id: "nope" }))).toBe("https://tutorspace.example/student");
    expect(await location(gatewayPost("fail", {}))).toBe("https://tutorspace.example/student");
    await POST(gatewayPost("fail", { tran_id: "x".repeat(31) }));
    expect(db.payment.findUnique).toHaveBeenCalledTimes(1);
  });
});
