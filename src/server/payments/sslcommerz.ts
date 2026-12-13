import "server-only";
import { z } from "zod";

// The SSLCommerz client: two calls, plain fetch, and every answer checked with Zod
// before any of it is used. No SDK, so nothing hidden happens between us and the gateway.

export type PaymentConfig = { storeId: string; storePassword: string; baseUrl: string; appUrl: string };

// Read when needed, so a missing setting gives a clear "not available" instead of a crash.
// The store password is a server secret: it is never sent to the browser.
export function paymentConfig(): PaymentConfig | null {
  const storeId = process.env.SSLCOMMERZ_STORE_ID;
  const storePassword = process.env.SSLCOMMERZ_STORE_PASSWORD;
  const baseUrl = process.env.SSLCOMMERZ_BASE_URL;
  const appUrl = process.env.BETTER_AUTH_URL; // our own address, for the gateway's return calls
  if (!storeId || !storePassword || !baseUrl || !appUrl) return null;
  return { storeId, storePassword, baseUrl: baseUrl.replace(/\/$/, ""), appUrl: appUrl.replace(/\/$/, "") };
}

const TIMEOUT_MS = 15_000;

// ---------- 1. Open a payment page ----------

export type SessionInput = {
  tranId: string; // ours, unique, at most 30 characters
  amountBdt: number;
  productName: string;
  customer: { name: string; email: string; phone: string };
};

const sessionAnswer = z.object({
  status: z.string(),
  failedreason: z.string().nullish(),
  GatewayPageURL: z.string().nullish(),
});

export type SessionResult = { ok: true; gatewayUrl: string } | { ok: false; reason: string };

// The gateway fails (HTTP 500, no answer) when a name contains a double quote, as found in
// the sandbox, so quotes and backslashes are taken out of the text we send.
export function gatewayText(value: string, max: number): string {
  return value.replace(/["\\]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}

export async function createSession(config: PaymentConfig, input: SessionInput): Promise<SessionResult> {
  const returnUrl = `${config.appUrl}/api/payments/return`;
  const form = new URLSearchParams({
    store_id: config.storeId,
    store_passwd: config.storePassword,
    total_amount: input.amountBdt.toFixed(2),
    currency: "BDT",
    tran_id: input.tranId,
    // The browser comes back here; `result` is only for the message shown, never trusted.
    success_url: `${returnUrl}?result=success`,
    fail_url: `${returnUrl}?result=fail`,
    cancel_url: `${returnUrl}?result=cancel`,
    // Server to server: SSLCommerz tells us about the payment even if the browser never returns.
    ipn_url: `${config.appUrl}/api/payments/ipn`,
    cus_name: gatewayText(input.customer.name, 50),
    cus_email: input.customer.email,
    cus_phone: input.customer.phone,
    // An online class has no address; the gateway still asks, so these are fixed.
    cus_add1: "Online class",
    cus_city: "Dhaka",
    cus_postcode: "1000",
    cus_country: "Bangladesh",
    shipping_method: "NO",
    product_name: gatewayText(input.productName, 100),
    product_category: "Education",
    product_profile: "non-physical-goods",
  });

  let raw: unknown;
  try {
    const response = await fetch(`${config.baseUrl}/gwprocess/v4/api.php`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return { ok: false, reason: `The payment gateway had an error (HTTP ${response.status}).` };
    raw = await response.json();
  } catch {
    return { ok: false, reason: "The payment gateway didn't answer." };
  }

  const answer = sessionAnswer.safeParse(raw);
  if (!answer.success) return { ok: false, reason: "The payment gateway sent an answer we don't understand." };
  if (answer.data.status !== "SUCCESS" || !answer.data.GatewayPageURL) {
    return { ok: false, reason: answer.data.failedreason || `The payment gateway said ${answer.data.status}.` };
  }
  // Students are only ever sent to SSLCommerz itself.
  if (!isGatewayAddress(answer.data.GatewayPageURL, config.baseUrl)) {
    return { ok: false, reason: "The payment gateway sent an unexpected address." };
  }
  return { ok: true, gatewayUrl: answer.data.GatewayPageURL };
}

// The payment page must be on SSLCommerz, over https. The one other case is the stand-in
// gateway the browser tests run on this computer (tests/e2e/fake-sslcommerz.mjs): only when the
// configured gateway itself is on localhost may its own page be used. A live server is never
// configured with a localhost gateway, so there the rule is exactly "SSLCommerz, https".
export function isGatewayAddress(value: string, baseUrl: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && (url.hostname === "sslcommerz.com" || url.hostname.endsWith(".sslcommerz.com"))) {
      return true;
    }
    const base = new URL(baseUrl);
    const local = base.hostname === "localhost" || base.hostname === "127.0.0.1";
    return local && url.origin === base.origin;
  } catch {
    return false;
  }
}

// ---------- 2. Ask the gateway whether a payment is real (the Validation API) ----------

const validationAnswer = z.object({
  status: z.string(),
  tran_id: z.string().nullish(),
  val_id: z.string().nullish(),
  amount: z.string().nullish(),
  currency: z.string().nullish(),
  bank_tran_id: z.string().nullish(),
  risk_level: z.union([z.string(), z.number()]).nullish(),
});

export type Validation =
  | {
      ok: true;
      tranId: string;
      valId: string;
      amount: number; // taka, as the gateway reports it
      currency: string;
      bankTranId: string | null;
      risky: boolean; // the gateway's own fraud flag (risk_level 1)
    }
  | { ok: false; reason: string };

// Only VALID or VALIDATED (already validated once) count as paid. Everything else, and any
// answer that can't be read, is "not paid". The caller still checks tran_id and amount.
export async function validatePayment(config: PaymentConfig, valId: string): Promise<Validation> {
  const url = new URL(`${config.baseUrl}/validator/api/validationserverAPI.php`);
  url.search = new URLSearchParams({
    val_id: valId,
    store_id: config.storeId,
    store_passwd: config.storePassword,
    format: "json",
  }).toString();

  let raw: unknown;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return { ok: false, reason: `The payment gateway had an error (HTTP ${response.status}).` };
    raw = await response.json();
  } catch {
    return { ok: false, reason: "The payment gateway didn't answer." };
  }

  const answer = validationAnswer.safeParse(raw);
  if (!answer.success) return { ok: false, reason: "The payment gateway sent an answer we don't understand." };
  const data = answer.data;
  if (data.status !== "VALID" && data.status !== "VALIDATED") return { ok: false, reason: `Not paid (${data.status}).` };
  const amount = Number(data.amount);
  if (!data.tran_id || !data.val_id || !data.currency || !data.amount || !Number.isFinite(amount)) {
    return { ok: false, reason: "The payment gateway's answer is missing details." };
  }
  return {
    ok: true,
    tranId: data.tran_id,
    valId: data.val_id,
    amount,
    currency: data.currency,
    bankTranId: data.bank_tran_id || null,
    risky: String(data.risk_level ?? "0") === "1",
  };
}

// ---------- 3. Refunds (merchantTransIDvalidationAPI.php) ----------
// One address does two jobs: with bank_tran_id + refund_trans_id it starts a refund, with
// refund_ref_id it says how a refund is going. In the sandbox we found that SSLCommerz accepts
// the same refund_trans_id twice, so the caller must never send a refund again on its own when
// it doesn't know what happened: every unclear answer is reported as "unclear".

const refundAnswer = z.object({
  APIConnect: z.string(),
  status: z.string().nullish(),
  refund_ref_id: z.string().nullish(),
  errorReason: z.string().nullish(),
});

export type RefundStart =
  | { kind: "accepted"; refundRefId: string } // SSLCommerz took it; the money is on its way
  | { kind: "refused"; reason: string } // a clear no: nothing was refunded
  | { kind: "unclear"; reason: string }; // no answer, or one we can't read: it may or may not have happened

export type RefundCheck =
  | { kind: "refunded" }
  | { kind: "processing" }
  | { kind: "stopped"; reason: string } // SSLCommerz says the refund was cancelled or failed
  | { kind: "unclear"; reason: string };

// SSLCommerz writes its error text HTML-escaped ("customer&#039;s").
function plainText(value: string): string {
  return value
    .replace(/&#0*39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .slice(0, 200);
}

async function askRefundApi(config: PaymentConfig, params: Record<string, string>) {
  const url = new URL(`${config.baseUrl}/validator/api/merchantTransIDvalidationAPI.php`);
  url.search = new URLSearchParams({
    ...params,
    store_id: config.storeId,
    store_passwd: config.storePassword,
    format: "json",
  }).toString();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return { ok: false as const, reason: `The payment gateway had an error (HTTP ${response.status}).` };
    const answer = refundAnswer.safeParse(await response.json());
    if (!answer.success) return { ok: false as const, reason: "The payment gateway sent an answer we don't understand." };
    return { ok: true as const, data: answer.data };
  } catch {
    return { ok: false as const, reason: "The payment gateway didn't answer." };
  }
}

export async function startRefund(
  config: PaymentConfig,
  input: { bankTranId: string; refundTransId: string; amountBdt: number; remarks: string },
): Promise<RefundStart> {
  const answer = await askRefundApi(config, {
    bank_tran_id: input.bankTranId,
    refund_trans_id: input.refundTransId,
    refund_amount: input.amountBdt.toFixed(2),
    refund_remarks: gatewayText(input.remarks, 100),
  });
  if (!answer.ok) return { kind: "unclear", reason: answer.reason };
  const { APIConnect, status, refund_ref_id, errorReason } = answer.data;
  // The request itself was turned away (bad details, store inactive): nothing was started.
  if (APIConnect !== "DONE") return { kind: "refused", reason: `SSLCommerz refused the request (${APIConnect}).` };
  if ((status === "success" || status === "processing") && refund_ref_id) {
    return { kind: "accepted", refundRefId: refund_ref_id };
  }
  if (status === "failed") return { kind: "refused", reason: plainText(errorReason || "SSLCommerz refused the refund.") };
  return { kind: "unclear", reason: `SSLCommerz answered "${status ?? "nothing"}" without a refund id.` };
}

export async function checkRefund(config: PaymentConfig, refundRefId: string): Promise<RefundCheck> {
  const answer = await askRefundApi(config, { refund_ref_id: refundRefId });
  if (!answer.ok) return { kind: "unclear", reason: answer.reason };
  const { APIConnect, status, errorReason } = answer.data;
  if (APIConnect !== "DONE") return { kind: "unclear", reason: `SSLCommerz didn't answer (${APIConnect}).` };
  if (status === "refunded") return { kind: "refunded" };
  if (status === "processing") return { kind: "processing" };
  if (status === "cancelled" || status === "failed") {
    return { kind: "stopped", reason: plainText(errorReason || `SSLCommerz says the refund was ${status}.`) };
  }
  return { kind: "unclear", reason: `SSLCommerz answered "${status ?? "nothing"}".` };
}
