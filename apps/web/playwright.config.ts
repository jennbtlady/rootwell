import { defineConfig, devices } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";

// Local runs read apps/web/.env.local for Supabase and database settings.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const ci = Boolean(process.env.CI);

// Each run is its own visitor. Checkout allows 10 tries per visitor per 10 minutes, and without
// this two runs close together would share one count and the second would be turned away.
process.env.E2E_VISITOR ??= `e2e-${randomUUID()}`;
// Set by scripts/e2e-parts.sh, which runs parts of the suite side by side.
const part = process.env.E2E_PART;

export default defineConfig({
  testDir: "./e2e",
  outputDir: part ? `./test-results/${part}` : "./test-results",
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: ci ? 1 : 0,
  reporter: ci ? "github" : "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
    extraHTTPHeaders: { "x-forwarded-for": process.env.E2E_VISITOR },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, grepInvert: /@phone|@mobile/ },
    { name: "phone", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" }, grep: /@phone/ },
    // The mobile browser pass (build plan, Phase 6): every form on Safari's engine at
    // iPhone size and on Chrome at Android size. Run with: pnpm exec playwright test --grep @mobile
    { name: "ios-safari", use: { ...devices["iPhone 13"] }, grep: /@mobile/ },
    { name: "android-chrome", use: { ...devices["Pixel 7"] }, grep: /@mobile/ },
  ],
  // Always the dev server, in CI too. A production build ignores MFA_ENFORCEMENT=off and
  // refuses the Stripe stand-ins, on purpose, and these tests rely on both.
  webServer: {
    command: "pnpm exec next dev --port 3000",
    url: "http://localhost:3000/api/v1/health",
    reuseExistingServer: !ci,
    timeout: 180_000,
    env: { MFA_ENFORCEMENT: "off", SMTP_URL: process.env.SMTP_URL ?? "smtp://127.0.0.1:54325" },
  },
});
