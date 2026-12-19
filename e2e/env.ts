/** Shared settings for the e2e run (test server, fake Brevo inbox, test database). */
export const E2E = {
  port: Number(process.env.E2E_PORT ?? 3100),
  get baseURL() {
    return `http://localhost:${this.port}`;
  },
  brevoPort: Number(process.env.FAKE_BREVO_PORT ?? 4010),
  get brevoURL() {
    return `http://localhost:${this.brevoPort}`;
  },
  /** External targets (meeting/booking/fallback) are served by the fake Brevo server under /stub. */
  get stubURL() {
    return `${this.brevoURL}/stub`;
  },
  databaseUrl: process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/seminer_e2e",
  cronSecret: "e2e-cron-secret",
  brevoKey: "e2e-brevo-key",
  webhookSecret: "e2e-webhook-secret",
  calendlyKey: "e2e-calendly-signing-key",
  admin: { email: "admin@e2e.test", password: "e2e-admin-password-123" },
  brand: "Almanya'da Emlak",
  senderEmail: "seminer@almanyada-emlak.test",
  /** Legal entity used only in Impressum/Datenschutz (test value). */
  legalCompany: "Muster Immobilien GmbH",
  tenantBookingUrl: `http://localhost:${Number(process.env.FAKE_BREVO_PORT ?? 4010)}/stub/booking/varsayilan`,
};
