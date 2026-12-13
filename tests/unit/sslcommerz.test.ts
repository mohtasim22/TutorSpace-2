import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  checkRefund,
  createSession,
  isGatewayAddress,
  paymentConfig,
  startRefund,
  validatePayment,
  type PaymentConfig,
} from "@/server/payments/sslcommerz";

// The gateway is replaced by a stand-in for fetch, so no real request is made.
const fetchMock = vi.fn();
const config: PaymentConfig = {
  storeId: "store1",
  storePassword: "secret1",
  baseUrl: "https://sandbox.sslcommerz.com",
  appUrl: "https://tutorspace.example",
};
const input = {
  tranId: "TS123",
  amountBdt: 500,
  productName: 'Seat in "Newton\'s laws"',
  customer: { name: "Rahim", email: "rahim@example.com", phone: "01712345678" },
};
const answer = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("paymentConfig", () => {
  it("is missing until every setting is there", () => {
    vi.stubEnv("SSLCOMMERZ_STORE_ID", "store1");
    vi.stubEnv("SSLCOMMERZ_STORE_PASSWORD", "secret1");
    vi.stubEnv("SSLCOMMERZ_BASE_URL", "https://sandbox.sslcommerz.com/");
    vi.stubEnv("BETTER_AUTH_URL", "");
    expect(paymentConfig()).toBeNull();
    vi.stubEnv("BETTER_AUTH_URL", "https://tutorspace.example/");
    expect(paymentConfig()).toEqual(config);
  });
});

describe("createSession", () => {
  it("asks for a BDT payment page with our return addresses and fixed address fields", async () => {
    fetchMock.mockResolvedValue(
      answer({ status: "SUCCESS", GatewayPageURL: "https://sandbox.sslcommerz.com/EasyCheckOut/abc" }),
    );
    await expect(createSession(config, input)).resolves.toEqual({
      ok: true,
      gatewayUrl: "https://sandbox.sslcommerz.com/EasyCheckOut/abc",
    });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("https://sandbox.sslcommerz.com/gwprocess/v4/api.php");
    const sent = Object.fromEntries(options.body as URLSearchParams);
    expect(sent).toMatchObject({
      store_id: "store1",
      store_passwd: "secret1",
      total_amount: "500.00",
      currency: "BDT",
      tran_id: "TS123",
      success_url: "https://tutorspace.example/api/payments/return?result=success",
      fail_url: "https://tutorspace.example/api/payments/return?result=fail",
      cancel_url: "https://tutorspace.example/api/payments/return?result=cancel",
      ipn_url: "https://tutorspace.example/api/payments/ipn",
      cus_name: "Rahim",
      cus_email: "rahim@example.com",
      cus_phone: "01712345678",
      cus_country: "Bangladesh",
      shipping_method: "NO",
      product_profile: "non-physical-goods",
    });
  });

  it("takes double quotes out of names (the gateway fails on them)", async () => {
    fetchMock.mockResolvedValue(answer({ status: "SUCCESS", GatewayPageURL: "https://sandbox.sslcommerz.com/x" }));
    await createSession(config, { ...input, customer: { ...input.customer, name: 'Rahim "Ray" Uddin' } });
    const sent = Object.fromEntries(fetchMock.mock.calls[0][1].body as URLSearchParams);
    expect(sent.cus_name).toBe("Rahim Ray Uddin");
    expect(sent.product_name).toBe("Seat in Newton's laws");
  });

  it("passes on the gateway's reason when it refuses", async () => {
    fetchMock.mockResolvedValue(answer({ status: "FAILED", failedreason: "Store Credential Error Or Store is De-active" }));
    await expect(createSession(config, input)).resolves.toEqual({
      ok: false,
      reason: "Store Credential Error Or Store is De-active",
    });
  });

  it("never sends a student to an address that isn't SSLCommerz", async () => {
    for (const address of ["https://evil.example/pay", "http://sandbox.sslcommerz.com/x", "https://sslcommerz.com.evil.example/x"]) {
      fetchMock.mockResolvedValue(answer({ status: "SUCCESS", GatewayPageURL: address }));
      await expect(createSession(config, input)).resolves.toMatchObject({ ok: false });
    }
  });

  it("copes with no answer, or an answer it can't read", async () => {
    fetchMock.mockRejectedValue(new Error("timeout"));
    await expect(createSession(config, input)).resolves.toMatchObject({ ok: false });
    fetchMock.mockResolvedValue(answer("<html>"));
    await expect(createSession(config, input)).resolves.toMatchObject({ ok: false });
    fetchMock.mockResolvedValue(answer(null, 500));
    await expect(createSession(config, input)).resolves.toEqual({
      ok: false,
      reason: "The payment gateway had an error (HTTP 500).",
    });
  });
});

describe("validatePayment", () => {
  const valid = {
    status: "VALID",
    tran_id: "TS123",
    val_id: "val1",
    amount: "500.00",
    currency: "BDT",
    bank_tran_id: "bank1",
    risk_level: "0",
  };

  it("asks the Validation API about the val_id, and reads a valid payment", async () => {
    fetchMock.mockResolvedValue(answer(valid));
    await expect(validatePayment(config, "val 1&x")).resolves.toEqual({
      ok: true,
      tranId: "TS123",
      valId: "val1",
      amount: 500,
      currency: "BDT",
      bankTranId: "bank1",
      risky: false,
    });
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.origin + url.pathname).toBe("https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php");
    // The val_id is sent as one value, so it can't add other parameters.
    expect(url.searchParams.get("val_id")).toBe("val 1&x");
    expect(url.searchParams.get("x")).toBeNull();
    expect(url.searchParams.get("format")).toBe("json");
  });

  it("accepts VALIDATED (already checked once) and reads the risk flag", async () => {
    fetchMock.mockResolvedValue(answer({ ...valid, status: "VALIDATED", risk_level: 1 }));
    await expect(validatePayment(config, "val1")).resolves.toMatchObject({ ok: true, risky: true });
  });

  it("treats every other status, a missing detail or an unreadable answer as not paid", async () => {
    for (const body of [
      { ...valid, status: "INVALID_TRANSACTION" },
      { ...valid, status: "FAILED" },
      { ...valid, tran_id: undefined },
      { ...valid, amount: "lots" },
      { ...valid, amount: null },
      "<html>",
    ]) {
      fetchMock.mockResolvedValue(answer(body));
      await expect(validatePayment(config, "val1")).resolves.toMatchObject({ ok: false });
    }
    fetchMock.mockRejectedValue(new Error("timeout"));
    await expect(validatePayment(config, "val1")).resolves.toMatchObject({ ok: false });
  });
});

describe("startRefund", () => {
  const refund = { bankTranId: "bank1", refundTransId: "RF1", amountBdt: 500, remarks: 'Booking "cancelled"' };

  it("asks the refund API with the payment's bank id, our fixed refund id and the amount", async () => {
    fetchMock.mockResolvedValue(answer({ APIConnect: "DONE", status: "success", refund_ref_id: "ref1", errorReason: "" }));
    await expect(startRefund(config, refund)).resolves.toEqual({ kind: "accepted", refundRefId: "ref1" });
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe("https://sandbox.sslcommerz.com/validator/api/merchantTransIDvalidationAPI.php");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      bank_tran_id: "bank1",
      refund_trans_id: "RF1",
      refund_amount: "500.00",
      refund_remarks: "Booking cancelled",
      store_id: "store1",
      store_passwd: "secret1",
      format: "json",
    });
  });

  it("a clear no is 'refused', with SSLCommerz's reason in plain text", async () => {
    fetchMock.mockResolvedValue(
      answer({ APIConnect: "DONE", status: "failed", errorReason: "Refund amount must not be more than customer&#039;s transaction amount!" }),
    );
    await expect(startRefund(config, refund)).resolves.toEqual({
      kind: "refused",
      reason: "Refund amount must not be more than customer's transaction amount!",
    });
    fetchMock.mockResolvedValue(answer({ APIConnect: "INVALID_REQUEST" }));
    await expect(startRefund(config, refund)).resolves.toMatchObject({ kind: "refused" });
  });

  it("anything it can't be sure about is 'unclear', never 'refused'", async () => {
    fetchMock.mockRejectedValue(new Error("timeout"));
    await expect(startRefund(config, refund)).resolves.toMatchObject({ kind: "unclear" });
    fetchMock.mockReset().mockResolvedValue(answer({}, 500));
    await expect(startRefund(config, refund)).resolves.toMatchObject({ kind: "unclear" });
    fetchMock.mockResolvedValue(answer("<html>"));
    await expect(startRefund(config, refund)).resolves.toMatchObject({ kind: "unclear" });
    // "success" without a refund id can't be followed up, so it isn't trusted either.
    fetchMock.mockResolvedValue(answer({ APIConnect: "DONE", status: "success" }));
    await expect(startRefund(config, refund)).resolves.toMatchObject({ kind: "unclear" });
  });
});

describe("checkRefund", () => {
  it("asks with the refund_ref_id and reads processing, refunded, or stopped", async () => {
    fetchMock.mockResolvedValue(answer({ APIConnect: "DONE", status: "processing", refund_ref_id: "ref1" }));
    await expect(checkRefund(config, "ref1")).resolves.toEqual({ kind: "processing" });
    expect(new URL(fetchMock.mock.calls[0][0]).searchParams.get("refund_ref_id")).toBe("ref1");
    fetchMock.mockResolvedValue(answer({ APIConnect: "DONE", status: "refunded" }));
    await expect(checkRefund(config, "ref1")).resolves.toEqual({ kind: "refunded" });
    fetchMock.mockResolvedValue(answer({ APIConnect: "DONE", status: "cancelled" }));
    await expect(checkRefund(config, "ref1")).resolves.toMatchObject({ kind: "stopped" });
    fetchMock.mockResolvedValue(answer({ APIConnect: "FAILED" }));
    await expect(checkRefund(config, "ref1")).resolves.toMatchObject({ kind: "unclear" });
  });
});

describe("isGatewayAddress", () => {
  const live = "https://sandbox.sslcommerz.com";
  it("accepts only SSLCommerz over https when the gateway is SSLCommerz", () => {
    expect(isGatewayAddress("https://sandbox.sslcommerz.com/EasyCheckOut/x", live)).toBe(true);
    expect(isGatewayAddress("https://securepay.sslcommerz.com/x", live)).toBe(true);
    expect(isGatewayAddress("http://sandbox.sslcommerz.com/x", live)).toBe(false);
    expect(isGatewayAddress("http://localhost:4010/pay/x", live)).toBe(false);
    expect(isGatewayAddress("not a url", live)).toBe(false);
  });

  it("lets the browser tests' stand-in gateway use its own page, and nothing else", () => {
    const fake = "http://localhost:4010";
    expect(isGatewayAddress("http://localhost:4010/pay/x", fake)).toBe(true);
    expect(isGatewayAddress("http://localhost:4011/pay/x", fake)).toBe(false);
    expect(isGatewayAddress("https://evil.example/pay", fake)).toBe(false);
    expect(isGatewayAddress("http://127.0.0.1:4010/pay/x", "http://127.0.0.1:4010")).toBe(true);
    // A gateway that merely calls itself "localhost" in a sub-domain is not local.
    expect(isGatewayAddress("https://localhost.evil.example/x", "https://localhost.evil.example")).toBe(false);
  });
});
