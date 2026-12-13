import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";
import { config as loadEnv } from "dotenv";

// Browser tests (npm run test:e2e). They start two servers:
//   - the fake SSLCommerz (tests/e2e/fake-sslcommerz.mjs) on port 4010;
//   - the built app (`next start`, so run `npm run build` first) on port 3100.
// The app is pointed at the Neon *test* branch and at the fake gateway, never at the live
// database or the real SSLCommerz. Emails and Claude are switched off for the run.
loadEnv({ quiet: true });
const testDatabase = process.env.TEST_DATABASE_URL;
if (!testDatabase) throw new Error("Set TEST_DATABASE_URL (the Neon test branch) to run the browser tests.");

const APP = "http://localhost:3100";
const GATEWAY = "http://localhost:4010";
const STORE_ID = "e2e-store";
const STORE_PASSWORD = "e2e-password";
// A fresh secret for each run; the test reads it to call the cron address.
process.env.E2E_CRON_SECRET ??= randomBytes(32).toString("hex");

export default defineConfig({
  testDir: "tests/e2e",
  // One test changes shared rows (its own e2e-* accounts), so the tests run one at a time.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  use: {
    baseURL: APP,
    ...devices["Desktop Chrome"],
    actionTimeout: 20_000,
    navigationTimeout: 45_000,
  },
  webServer: [
    {
      command: "node tests/e2e/fake-sslcommerz.mjs",
      url: `${GATEWAY}/health`,
      reuseExistingServer: false,
      env: {
        FAKE_SSLCOMMERZ_PORT: "4010",
        FAKE_SSLCOMMERZ_STORE_ID: STORE_ID,
        FAKE_SSLCOMMERZ_STORE_PASSWORD: STORE_PASSWORD,
      },
    },
    {
      command: "npx next start -p 3100",
      url: APP,
      // Never reuse a server that is already running: it might be on another database.
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        DATABASE_URL: testDatabase,
        BETTER_AUTH_URL: APP,
        SSLCOMMERZ_BASE_URL: GATEWAY,
        SSLCOMMERZ_STORE_ID: STORE_ID,
        SSLCOMMERZ_STORE_PASSWORD: STORE_PASSWORD,
        CRON_SECRET: process.env.E2E_CRON_SECRET,
        // Switched off: no real emails, no Claude calls.
        SMTP_PASSWORD: "",
        ANTHROPIC_API_KEY: "",
      },
    },
  ],
});
