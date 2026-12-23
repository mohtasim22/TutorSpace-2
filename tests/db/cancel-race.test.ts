import { afterEach, describe, expect, it, vi } from "vitest";
import { makeClass, testDatabaseUrl } from "./fixtures";

// The cancel runs on the real test database. Only the session and SSLCommerz are stand-ins:
// the refund call takes a moment and counts how often it is made.
const gateway = vi.hoisted(() => ({
  paymentConfig: vi.fn(() => ({ storeId: "s", storePassword: "p", baseUrl: "https://x", appUrl: "https://y" })),
  startRefund: vi.fn(async () => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return { kind: "accepted", refundRefId: `ref-${Math.random()}` };
  }),
  checkRefund: vi.fn(),
}));
const session = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/db", async () => ({ db: (await import("./fixtures")).testDb() }));
vi.mock("@/server/auth/session", () => session);
vi.mock("@/server/payments/sslcommerz", () => gateway);
vi.mock("@/server/payments/notify", () => ({ emailRefundStarted: vi.fn() }));

describe.skipIf(!testDatabaseUrl)("cancelling, on a real database", () => {
  const cleanups: (() => Promise<void>)[] = [];
  afterEach(async () => {
    while (cleanups.length) await cleanups.pop()!();
  }, 60_000);

  it("four cancels of the same paid booking at the same moment: the money is refunded once", async () => {
    const { db } = await import("@/lib/db");
    const { cancelBooking } = await import("@/server/booking/cancel");
    const fixture = await makeClass(db, 2, 1);
    cleanups.push(fixture.remove);
    const tutor = await db.classSlot.findUnique({
      where: { id: fixture.classId },
      select: { tutor: { select: { userId: true } } },
    });
    // The tutor cancels (always a full refund), e.g. clicking in several tabs at once.
    session.getCurrentUser.mockResolvedValue({ id: tutor!.tutor.userId, role: "TUTOR", status: "ACTIVE" });
    const booking = await db.booking.create({
      data: {
        classId: fixture.classId,
        studentId: fixture.studentIds[0],
        status: "CONFIRMED",
        priceBdt: 500,
        ...fixture.agreed,
        holdExpiresAt: new Date(),
        confirmedAt: new Date(),
        payments: {
          create: { tranId: `TSRACE${Date.now().toString(36)}`, amountBdt: 500, status: "PAID", bankTranId: "bank-race" },
        },
      },
      select: { id: true },
    });

    const results = await Promise.all(Array.from({ length: 4 }, () => cancelBooking(booking.id, null)));

    // SSLCommerz was asked exactly once. Every other click is told the refund is already on its
    // way, or to wait, depending on how far the first one had got; none sends a refund.
    expect(gateway.startRefund).toHaveBeenCalledTimes(1);
    expect(results).toContainEqual({ ok: true, refund: "processing", classId: fixture.classId, by: "TUTOR" });
    for (const result of results) {
      if (result.ok) expect(result.refund).toBe("processing");
    }
    const after = await db.booking.findUnique({
      where: { id: booking.id },
      select: { status: true, cancelledBy: true, payments: { select: { refundStatus: true, refundTransId: true } } },
    });
    expect(after).toMatchObject({ status: "CANCELLED", cancelledBy: "TUTOR", payments: [{ refundStatus: "PROCESSING" }] });
    expect(after!.payments[0].refundTransId).toMatch(/^RF[0-9a-f]{26}$/);
  }, 60_000);
});
