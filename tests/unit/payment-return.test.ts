import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Stand-in for the database: the return route may only read it.
const db = vi.hoisted(() => ({ payment: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() } }));
vi.mock("@/lib/db", () => ({ db }));

import { POST } from "@/app/api/payments/return/route";

function gatewayPost(result: string, fields: Record<string, string>) {
  return new NextRequest(`https://tutorspace.example/api/payments/return?result=${result}`, {
    method: "POST",
    body: new URLSearchParams(fields),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  db.payment.findUnique.mockResolvedValue({ booking: { classId: "class1" } });
});

describe("POST /api/payments/return", () => {
  it("sends the browser back to the class page with a 303, and changes nothing", async () => {
    const response = await POST(gatewayPost("success", { tran_id: "TS123", status: "VALID" }));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://tutorspace.example/classes/class1?payment=checking");
    expect(db.payment.findUnique).toHaveBeenCalledWith({
      where: { tranId: "TS123" },
      select: { booking: { select: { classId: true } } },
    });
    expect(db.payment.update).not.toHaveBeenCalled();
    expect(db.payment.updateMany).not.toHaveBeenCalled();
  });

  it("says 'not completed' after a failed or cancelled payment", async () => {
    for (const result of ["fail", "cancel", "anything"]) {
      const response = await POST(gatewayPost(result, { tran_id: "TS123" }));
      expect(response.headers.get("location")).toBe("https://tutorspace.example/classes/class1?payment=not-completed");
    }
  });

  it("goes to the student's home for an unknown, missing or over-long tran_id", async () => {
    db.payment.findUnique.mockResolvedValue(null);
    expect((await POST(gatewayPost("success", { tran_id: "nope" }))).headers.get("location")).toBe(
      "https://tutorspace.example/student",
    );
    expect((await POST(gatewayPost("success", {}))).headers.get("location")).toBe("https://tutorspace.example/student");
    await POST(gatewayPost("success", { tran_id: "x".repeat(31) }));
    expect(db.payment.findUnique).toHaveBeenCalledTimes(1);
  });
});
