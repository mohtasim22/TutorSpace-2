import { beforeEach, describe, expect, it, vi } from "vitest";

// Stand-ins for the session, the database and the gateway client.
const db = vi.hoisted(() => ({ booking: { findFirst: vi.fn() }, payment: { create: vi.fn() } }));
const { requireRole } = vi.hoisted(() => ({ requireRole: vi.fn() }));
const gateway = vi.hoisted(() => ({ createSession: vi.fn(), paymentConfig: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/auth/session", () => ({ requireRole }));
vi.mock("@/server/payments/sslcommerz", () => gateway);

import { newTranId, startPayment } from "@/server/payments/start";

const now = new Date("2026-12-11T04:00:00Z");
const config = { storeId: "s", storePassword: "p", baseUrl: "https://sandbox.sslcommerz.com", appUrl: "https://x" };
const held = {
  status: "HELD",
  holdExpiresAt: new Date("2026-12-11T04:10:00Z"),
  priceBdt: 500,
  class: { title: "Newton's laws" },
  student: { name: "Rahim", email: "rahim@example.com", phone: "01712345678" },
};

beforeEach(() => {
  vi.clearAllMocks();
  requireRole.mockResolvedValue({ id: "student1" });
  db.booking.findFirst.mockResolvedValue(held);
  db.payment.create.mockResolvedValue({ id: "payment1" });
  gateway.paymentConfig.mockReturnValue(config);
  gateway.createSession.mockResolvedValue({ ok: true, gatewayUrl: "https://sandbox.sslcommerz.com/EasyCheckOut/abc" });
});

describe("newTranId", () => {
  it("is at most 30 characters (the gateway's limit) and different every time", () => {
    const ids = new Set(Array.from({ length: 1000 }, newTranId));
    expect(ids.size).toBe(1000);
    for (const id of ids) expect(id).toMatch(/^TS[0-9a-f]{26}$/);
  });
});

describe("startPayment", () => {
  it("opens the payment page for the student's own held seat, at the booked price", async () => {
    await expect(startPayment("booking1", now)).resolves.toEqual({
      ok: true,
      gatewayUrl: "https://sandbox.sslcommerz.com/EasyCheckOut/abc",
    });
    expect(requireRole).toHaveBeenCalledWith("STUDENT");
    expect(db.booking.findFirst.mock.calls[0][0].where).toEqual({ id: "booking1", studentId: "student1" });
    const [, sent] = gateway.createSession.mock.calls[0];
    expect(sent).toMatchObject({
      amountBdt: 500,
      customer: { name: "Rahim", email: "rahim@example.com", phone: "01712345678" },
    });
  });

  it("saves the Payment row (same tran_id and amount) before calling the gateway", async () => {
    await startPayment("booking1", now);
    const saved = db.payment.create.mock.calls[0][0].data;
    expect(saved).toEqual({ bookingId: "booking1", tranId: expect.stringMatching(/^TS/), amountBdt: 500 });
    expect(gateway.createSession.mock.calls[0][1].tranId).toBe(saved.tranId);
    expect(db.payment.create.mock.invocationCallOrder[0]).toBeLessThan(
      gateway.createSession.mock.invocationCallOrder[0],
    );
  });

  it("refuses someone else's booking, a paid seat and a hold that ran out, without calling the gateway", async () => {
    db.booking.findFirst.mockResolvedValueOnce(null);
    await expect(startPayment("booking1", now)).resolves.toEqual({ ok: false, message: "Booking not found." });
    db.booking.findFirst.mockResolvedValueOnce({ ...held, status: "CONFIRMED" });
    await expect(startPayment("booking1", now)).resolves.toMatchObject({ ok: false });
    db.booking.findFirst.mockResolvedValueOnce({ ...held, holdExpiresAt: now });
    await expect(startPayment("booking1", now)).resolves.toMatchObject({
      ok: false,
      message: "Your hold has run out. Book again if a seat is free.",
    });
    db.booking.findFirst.mockResolvedValueOnce({ ...held, status: "EXPIRED" });
    await expect(startPayment("booking1", now)).resolves.toMatchObject({ ok: false });
    expect(db.payment.create).not.toHaveBeenCalled();
    expect(gateway.createSession).not.toHaveBeenCalled();
  });

  it("checks the booking before saying whether payments are set up", async () => {
    gateway.paymentConfig.mockReturnValue(null);
    db.booking.findFirst.mockResolvedValueOnce(null);
    await expect(startPayment("booking1", now)).resolves.toEqual({ ok: false, message: "Booking not found." });
    await expect(startPayment("booking1", now)).resolves.toMatchObject({
      ok: false,
      message: "Online payment isn't available right now. Please try again later.",
    });
    expect(db.payment.create).not.toHaveBeenCalled();
  });

  it("keeps the seat held and says so plainly if the gateway refuses", async () => {
    gateway.createSession.mockResolvedValue({ ok: false, reason: "Store Credential Error" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(startPayment("booking1", now)).resolves.toEqual({
      ok: false,
      message: "The payment page couldn't be opened. Please try again.",
    });
  });
});
