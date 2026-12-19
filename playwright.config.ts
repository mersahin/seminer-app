import { defineConfig, devices } from "@playwright/test";
import { E2E } from "./e2e/env";

/**
 * End-to-end tests: real browser, real Next.js production build, real Postgres,
 * fake Brevo inbox (e2e/fake-brevo.mjs) for every email.
 *   npm run build && npm run e2e
 * Tests share one database and the reminder cron touches every seminar, so they run serially.
 */
const appEnv = {
  DATABASE_URL: E2E.databaseUrl,
  APP_URL: E2E.baseURL,
  AUTH_SECRET: "e2e-auth-secret-at-least-32-characters-long",
  CRON_SECRET: E2E.cronSecret,
  BREVO_API_KEY: E2E.brevoKey,
  BREVO_API_URL: E2E.brevoURL,
  BREVO_WEBHOOK_SECRET: E2E.webhookSecret,
  SMTP2GO_WEBHOOK_SECRET: E2E.webhookSecret,
  CALENDLY_WEBHOOK_SIGNING_KEY: E2E.calendlyKey,
  EMAIL_FROM: E2E.senderEmail,
  DEFAULT_TENANT_SLUG: "default",
};

export default defineConfig({
  testDir: "./e2e/specs",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["github"], ["list"], ["html", { open: "never" }]] : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: E2E.baseURL,
    locale: "tr-TR",
    timezoneId: "Europe/Berlin",
    trace: "off",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /mobile\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec/ },
  ],
  webServer: [
    {
      command: "node e2e/fake-brevo.mjs",
      url: `${E2E.brevoURL}/_health`,
      env: { FAKE_BREVO_PORT: String(E2E.brevoPort), BREVO_API_KEY: E2E.brevoKey },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `npx tsx e2e/setup-db.ts && npx next start -p ${E2E.port}`,
      url: `${E2E.baseURL}/api/health`,
      env: { ...appEnv, E2E_DATABASE_URL: E2E.databaseUrl },
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
