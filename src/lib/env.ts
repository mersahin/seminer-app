import { getCloudflareContext } from "@opennextjs/cloudflare";

export type AppEnv = {
  DATABASE_URL?: string;
  HYPERDRIVE?: { connectionString: string };
  APP_URL?: string;
  AUTH_SECRET?: string;
  BREVO_API_KEY?: string;
  /** Override for tests (fake Brevo inbox); defaults to the real Brevo API. */
  BREVO_API_URL?: string;
  BREVO_WEBHOOK_SECRET?: string;
  CRON_SECRET?: string;
  DEFAULT_TENANT_SLUG?: string;
  EMAIL_FROM?: string;
  EMAIL_FROM_NAME?: string;
  /** Primary email provider: "smtp2go" | "cloudflare" (binding MAILER) | "brevo" (default). Brevo is the fallback. */
  MAIL_PROVIDER?: string;
  NEON_STORAGE_LIMIT_MB?: string;
  SMTP2GO_API_KEY?: string;
  /** Defaults to the EU endpoint (data stays in the EU); tests point it at the fake inbox. */
  SMTP2GO_API_URL?: string;
  /** Password in the SMTP2GO webhook URL (?secret=…); SMTP2GO does not sign webhooks. */
  SMTP2GO_WEBHOOK_SECRET?: string;
  /** Plan limits (free: 1000 / 200). 0 = no limit. Near the limit mail goes via Brevo. */
  SMTP2GO_MONTHLY_LIMIT?: string;
  SMTP2GO_DAILY_LIMIT?: string;
  /** Signing key of the Calendly webhook subscription (lib/calendly.ts). Unset = webhook off. */
  CALENDLY_WEBHOOK_SIGNING_KEY?: string;
  TEST_ENV?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
};

export function getEnv(): AppEnv {
  let cf: Record<string, unknown> = {};
  try {
    cf = getCloudflareContext().env as unknown as Record<string, unknown>;
  } catch {
    // Not running on Workers (tests, scripts, next dev without CF context).
  }
  const pick = (k: keyof AppEnv) => process.env[k] ?? (cf[k] as string | undefined);
  return {
    DATABASE_URL: pick("DATABASE_URL"),
    HYPERDRIVE: cf.HYPERDRIVE as AppEnv["HYPERDRIVE"],
    APP_URL: (pick("APP_URL") ?? "http://localhost:3000").replace(/\/$/, ""),
    AUTH_SECRET: pick("AUTH_SECRET"),
    BREVO_API_KEY: pick("BREVO_API_KEY"),
    BREVO_API_URL: (pick("BREVO_API_URL") ?? "https://api.brevo.com").replace(/\/$/, ""),
    BREVO_WEBHOOK_SECRET: pick("BREVO_WEBHOOK_SECRET"),
    CRON_SECRET: pick("CRON_SECRET"),
    DEFAULT_TENANT_SLUG: pick("DEFAULT_TENANT_SLUG") ?? "default",
    EMAIL_FROM: pick("EMAIL_FROM"),
    EMAIL_FROM_NAME: pick("EMAIL_FROM_NAME"),
    MAIL_PROVIDER: pick("MAIL_PROVIDER"),
    NEON_STORAGE_LIMIT_MB: pick("NEON_STORAGE_LIMIT_MB"),
    SMTP2GO_API_KEY: pick("SMTP2GO_API_KEY"),
    SMTP2GO_API_URL: (pick("SMTP2GO_API_URL") ?? "https://eu-api.smtp2go.com/v3").replace(/\/$/, ""),
    SMTP2GO_WEBHOOK_SECRET: pick("SMTP2GO_WEBHOOK_SECRET"),
    SMTP2GO_MONTHLY_LIMIT: pick("SMTP2GO_MONTHLY_LIMIT"),
    SMTP2GO_DAILY_LIMIT: pick("SMTP2GO_DAILY_LIMIT"),
    CALENDLY_WEBHOOK_SIGNING_KEY: pick("CALENDLY_WEBHOOK_SIGNING_KEY"),
    TEST_ENV: pick("TEST_ENV"),
    TURNSTILE_SITE_KEY: pick("TURNSTILE_SITE_KEY"),
    TURNSTILE_SECRET: pick("TURNSTILE_SECRET"),
  };
}
