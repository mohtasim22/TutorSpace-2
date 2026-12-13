// A stand-in for SSLCommerz, used only by the browser tests (npm run test:e2e).
//
// It answers the same four addresses our client calls (src/server/payments/sslcommerz.ts), with
// answers shaped like the real gateway's, and shows a one-button "payment page". So the whole
// path can be tested on one computer, without the real sandbox and without any money:
//   book a seat -> payment session -> payment page -> IPN + browser return -> Validation API ->
//   booking confirmed -> cancel -> refund API -> refund status.
// It keeps everything in memory and forgets it when it stops.

import { createServer } from "node:http";
import { randomBytes } from "node:crypto";

const PORT = Number(process.env.FAKE_SSLCOMMERZ_PORT ?? 4010);
const ORIGIN = `http://localhost:${PORT}`;
const STORE_ID = process.env.FAKE_SSLCOMMERZ_STORE_ID ?? "e2e-store";
const STORE_PASSWORD = process.env.FAKE_SSLCOMMERZ_STORE_PASSWORD ?? "e2e-password";

const sessions = new Map(); // tran_id -> the session our app asked for
const payments = new Map(); // val_id -> a finished payment
const refunds = new Map(); // refund_ref_id -> a refund

const id = (prefix) => `${prefix}${randomBytes(6).toString("hex")}`;
const escape = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "content-type": type });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}

async function readForm(req) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return new URLSearchParams(raw);
}

const storeOk = (params) => params.get("store_id") === STORE_ID && params.get("store_passwd") === STORE_PASSWORD;

// A page that posts the given fields to `url` as soon as it loads, like SSLCommerz does when it
// sends the student's browser back to the shop.
function postBack(url, fields) {
  const inputs = Object.entries(fields)
    .map(([name, value]) => `<input type="hidden" name="${escape(name)}" value="${escape(value)}">`)
    .join("");
  return `<!doctype html><title>Returning to the shop</title><form id="back" method="post" action="${escape(url)}">${inputs}</form>
<script>document.getElementById("back").submit()</script>`;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", ORIGIN);
  try {
    // Playwright waits for this before it starts the tests.
    if (url.pathname === "/health") return send(res, 200, "ok", "text/plain");

    // 1. Our server asks for a payment session.
    if (req.method === "POST" && url.pathname === "/gwprocess/v4/api.php") {
      const form = await readForm(req);
      if (!storeOk(form)) return send(res, 200, { status: "FAILED", failedreason: "Store Credential Error Or Store is De-active" });
      const tranId = form.get("tran_id");
      const amount = Number(form.get("total_amount"));
      if (!tranId || !(amount >= 10) || form.get("currency") !== "BDT") {
        return send(res, 200, { status: "FAILED", failedreason: "Invalid data" });
      }
      sessions.set(tranId, {
        tranId,
        amount: form.get("total_amount"),
        productName: form.get("product_name") ?? "",
        successUrl: form.get("success_url"),
        cancelUrl: form.get("cancel_url"),
        ipnUrl: form.get("ipn_url"),
      });
      return send(res, 200, { status: "SUCCESS", failedreason: "", GatewayPageURL: `${ORIGIN}/pay/${tranId}` });
    }

    // 2. The student's browser opens the payment page.
    const page = url.pathname.match(/^\/pay\/([^/]+)$/);
    if (req.method === "GET" && page) {
      const session = sessions.get(page[1]);
      if (!session) return send(res, 404, "No such payment", "text/plain");
      return send(
        res,
        200,
        `<!doctype html><title>Fake SSLCommerz</title>
<h1>Fake SSLCommerz (test only)</h1>
<p>${escape(session.productName)}: BDT ${escape(session.amount)}</p>
<form method="post" action="/pay/${escape(session.tranId)}/done"><button name="choice" value="pay">Pay now</button>
<button name="choice" value="cancel">Cancel payment</button></form>`,
        "text/html",
      );
    }

    // 3. The student pays (or cancels). Like the real gateway, a payment is reported twice:
    //    server to server (the IPN) and through the student's browser. Our app must handle both,
    //    and the second must change nothing.
    const done = url.pathname.match(/^\/pay\/([^/]+)\/done$/);
    if (req.method === "POST" && done) {
      const session = sessions.get(done[1]);
      if (!session) return send(res, 404, "No such payment", "text/plain");
      const form = await readForm(req);
      if (form.get("choice") !== "pay") {
        return send(res, 200, postBack(session.cancelUrl, { tran_id: session.tranId, status: "CANCELLED" }), "text/html");
      }
      const valId = id("val");
      payments.set(valId, { ...session, valId, bankTranId: id("bank"), validated: false });
      const fields = { tran_id: session.tranId, val_id: valId, amount: session.amount, currency: "BDT", status: "VALID" };
      await fetch(session.ipnUrl, { method: "POST", body: new URLSearchParams(fields) }).catch((error) => {
        console.error("fake SSLCommerz: the IPN failed:", error.message);
      });
      return send(res, 200, postBack(session.successUrl, fields), "text/html");
    }

    // 4. Our server asks what a val_id really means (the Validation API).
    if (req.method === "GET" && url.pathname === "/validator/api/validationserverAPI.php") {
      if (!storeOk(url.searchParams)) return send(res, 200, { status: "INVALID_TRANSACTION" });
      const payment = payments.get(url.searchParams.get("val_id") ?? "");
      if (!payment) return send(res, 200, { status: "INVALID_TRANSACTION" });
      const status = payment.validated ? "VALIDATED" : "VALID";
      payment.validated = true;
      return send(res, 200, {
        status,
        tran_id: payment.tranId,
        val_id: payment.valId,
        amount: payment.amount,
        currency: "BDT",
        bank_tran_id: payment.bankTranId,
        risk_level: "0",
      });
    }

    // 5. Refunds: start one (bank_tran_id + refund_trans_id) or ask about one (refund_ref_id).
    //    A refund is "processing" when started and "refunded" when asked about later, as on the
    //    real gateway, where the money moves in the background.
    if (req.method === "GET" && url.pathname === "/validator/api/merchantTransIDvalidationAPI.php") {
      const params = url.searchParams;
      if (!storeOk(params)) return send(res, 200, { APIConnect: "INVALID_REQUEST" });
      const refRefId = params.get("refund_ref_id");
      if (refRefId) {
        const refund = refunds.get(refRefId);
        return send(res, 200, refund ? { APIConnect: "DONE", status: "refunded" } : { APIConnect: "DONE", status: "failed", errorReason: "Unknown refund" });
      }
      const bankTranId = params.get("bank_tran_id");
      const paid = [...payments.values()].find((p) => p.bankTranId === bankTranId);
      if (!paid || !params.get("refund_trans_id")) {
        return send(res, 200, { APIConnect: "DONE", status: "failed", errorReason: "Invalid bank_tran_id" });
      }
      const refundRefId = id("ref");
      refunds.set(refundRefId, { bankTranId, refundTransId: params.get("refund_trans_id") });
      return send(res, 200, { APIConnect: "DONE", status: "success", refund_ref_id: refundRefId });
    }

    send(res, 404, "Not found", "text/plain");
  } catch (error) {
    console.error("fake SSLCommerz:", error);
    send(res, 500, "Fake gateway error", "text/plain");
  }
});

server.listen(PORT, "localhost", () => console.log(`fake SSLCommerz on ${ORIGIN}`));
