// Checks that the SSLCommerz store ID and password work, by asking the gateway to
// open a ৳10 payment session. Nothing is charged: the session is never paid.
//
//   npm run check:sslcommerz
//
// It uses SSLCOMMERZ_STORE_ID, SSLCOMMERZ_STORE_PASSWORD and SSLCOMMERZ_BASE_URL from .env.
// The customer details are made up; no real person's details are sent.
import "dotenv/config";

const storeId = process.env.SSLCOMMERZ_STORE_ID;
const storePassword = process.env.SSLCOMMERZ_STORE_PASSWORD;
const baseUrl = process.env.SSLCOMMERZ_BASE_URL;
const appUrl = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";

if (!storeId || !storePassword || !baseUrl) {
  console.error("Set SSLCOMMERZ_STORE_ID, SSLCOMMERZ_STORE_PASSWORD and SSLCOMMERZ_BASE_URL in .env first.");
  process.exit(1);
}

const form = new URLSearchParams({
  store_id: storeId,
  store_passwd: storePassword,
  total_amount: "10.00",
  currency: "BDT",
  tran_id: `CHECK-${Date.now()}`, // unique, under 30 characters
  success_url: `${appUrl}/api/payments/return`,
  fail_url: `${appUrl}/api/payments/return`,
  cancel_url: `${appUrl}/api/payments/return`,
  ipn_url: `${appUrl}/api/payments/ipn`,
  cus_name: "Test Student",
  cus_email: "test.student@example.com",
  cus_phone: "01700000000",
  cus_add1: "Online class",
  cus_city: "Dhaka",
  cus_country: "Bangladesh",
  shipping_method: "NO",
  product_name: "Credential check",
  product_category: "Education",
  product_profile: "non-physical-goods",
});

async function main() {
  const response = await fetch(`${baseUrl}/gwprocess/v4/api.php`, { method: "POST", body: form });
  const body = (await response.json()) as { status?: string; failedreason?: string; GatewayPageURL?: string };

  if (body.status === "SUCCESS" && body.GatewayPageURL) {
    console.log(`Credentials work. Gateway: ${new URL(baseUrl!).host}`);
    console.log(`Payment page (look only, do not pay yet): ${body.GatewayPageURL}`);
    return;
  }
  console.error(`The gateway refused: ${body.failedreason ?? body.status ?? `HTTP ${response.status}`}`);
  process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});