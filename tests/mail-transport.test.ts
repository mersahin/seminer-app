import { describe, expect, it, vi } from "vitest";
import { deliver, mailProvider, type CfMailer, type OutgoingMail } from "../src/lib/mail-transport";
import type { AppEnv } from "../src/lib/env";

const mail: OutgoingMail = {
  from: { name: "Almanya'da Emlak", email: "info@example.com" },
  to: { email: "kisi@example.org", name: "Ayşe Örnek" },
  replyTo: "info@example.com",
  subject: "Kaydınız onaylandı",
  html: '<p>Merhaba <a href="https://seminer.example.com/j/abc123">link</a></p>',
  text: "Merhaba https://seminer.example.com/j/abc123",
  attachments: [{ name: "seminer.ics", contentBase64: "QkVHSU4=", type: "text/calendar" }],
  headers: { "List-Unsubscribe": "<https://seminer.example.com/api/unsubscribe/x>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  tags: ["confirmation"],
  emailMessageId: "m1",
};

const env = (over: Partial<AppEnv> = {}): AppEnv => ({ BREVO_API_URL: "https://brevo.test", BREVO_API_KEY: "k", ...over }) as AppEnv;
const room = async () => true;
const okFetch = () => vi.fn(async () => new Response(JSON.stringify({ messageId: "<brevo-1>" }), { status: 201 })) as unknown as typeof fetch;

describe("mail transport", () => {
  it("defaults to Brevo", async () => {
    const f = okFetch();
    const mailer = { send: vi.fn() };
    const r = await deliver(mail, { env: env(), mailer, fetch: f });
    expect(r).toEqual({ ok: true, provider: "brevo", messageId: "<brevo-1>" });
    expect(mailer.send).not.toHaveBeenCalled();
    const body = JSON.parse((f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0][1].body as string);
    expect(body.headers["X-Mailin-custom"]).toContain("m1");
    expect(body.attachment).toEqual([{ name: "seminer.ics", content: "QkVHSU4=" }]);
    expect(mailProvider(env())).toBe("brevo");
  });

  it("MAIL_PROVIDER=cloudflare sends through the binding with links, attachments and headers untouched", async () => {
    const f = okFetch();
    const send = vi.fn(async () => ({ messageId: "cf-1" }));
    const r = await deliver(mail, { env: env({ MAIL_PROVIDER: "cloudflare" }), mailer: { send } as CfMailer, fetch: f });
    expect(r).toEqual({ ok: true, provider: "cloudflare", messageId: "cf-1" });
    expect(f).not.toHaveBeenCalled();
    const arg = (send.mock.calls[0] as unknown[])[0] as Parameters<CfMailer["send"]>[0];
    expect(arg.from).toEqual({ email: "info@example.com", name: "Almanya'da Emlak" });
    expect(arg.to).toEqual({ email: "kisi@example.org", name: "Ayşe Örnek" });
    expect(arg.replyTo).toBe("info@example.com");
    expect(arg.html).toContain('href="https://seminer.example.com/j/abc123"');
    expect(arg.attachments).toEqual([{ content: "QkVHSU4=", filename: "seminer.ics", type: "text/calendar", disposition: "attachment" }]);
    expect(arg.headers).toEqual(mail.headers);
  });

  it("falls back to Brevo when Cloudflare refuses", async () => {
    const f = okFetch();
    const send = vi.fn(async () => {
      throw Object.assign(new Error("domain not onboarded"), { code: "E_SENDER_DOMAIN_NOT_AVAILABLE" });
    });
    const r = await deliver(mail, { env: env({ MAIL_PROVIDER: "cloudflare" }), mailer: { send } as unknown as CfMailer, fetch: f });
    expect(r).toMatchObject({ ok: true, provider: "brevo" });
  });

  it("falls back to Brevo when the binding is missing", async () => {
    const r = await deliver(mail, { env: env({ MAIL_PROVIDER: "cloudflare" }), mailer: null, fetch: okFetch() });
    expect(r).toMatchObject({ ok: true, provider: "brevo" });
  });

  it("throws when Cloudflare fails and Brevo is not configured", async () => {
    const send = vi.fn(async () => {
      throw new Error("boom");
    });
    await expect(deliver(mail, { env: env({ MAIL_PROVIDER: "cloudflare", BREVO_API_KEY: undefined }), mailer: { send } as unknown as CfMailer })).rejects.toThrow("boom");
  });

  it("skips when nothing is configured", async () => {
    const r = await deliver(mail, { env: env({ BREVO_API_KEY: undefined }), mailer: null });
    expect(r).toMatchObject({ ok: false, status: "skipped" });
  });

  it("MAIL_PROVIDER=smtp2go posts to the EU API with sender, reply-to and attachments, no link rewriting", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ data: { succeeded: 1, failed: 0, failures: [], email_id: "s2g-1" } }), { status: 200 })) as unknown as typeof fetch;
    const r = await deliver(mail, { env: env({ MAIL_PROVIDER: "smtp2go", SMTP2GO_API_KEY: "api-x", SMTP2GO_API_URL: "https://eu-api.smtp2go.com/v3" }), mailer: null, fetch: f, smtp2goRoom: room });
    expect(r).toEqual({ ok: true, provider: "smtp2go", messageId: "s2g-1" });
    const [url, init] = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0];
    expect(url).toBe("https://eu-api.smtp2go.com/v3/email/send");
    const body = JSON.parse(init.body as string);
    expect(body.sender).toBe("Almanya'da Emlak <info@example.com>");
    expect(body.to).toEqual(["Ayşe Örnek <kisi@example.org>"]);
    expect(body.html_body).toBe(mail.html);
    expect(body.custom_headers).toContainEqual({ header: "Reply-To", value: "info@example.com" });
    expect(body.custom_headers).toContainEqual({ header: "List-Unsubscribe-Post", value: "List-Unsubscribe=One-Click" });
    expect(body.attachments).toEqual([{ filename: "seminer.ics", fileblob: "QkVHSU4=", mimetype: "text/calendar" }]);
  });

  it("SMTP2GO fastaccept answer (only email_id) counts as sent", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ request_id: "r", data: { email_id: "1x-abc" } }), { status: 200 })) as unknown as typeof fetch;
    const r = await deliver(mail, { env: env({ MAIL_PROVIDER: "smtp2go", SMTP2GO_API_KEY: "api-x", SMTP2GO_API_URL: "https://eu-api.smtp2go.com/v3" }), mailer: null, fetch: f, smtp2goRoom: room });
    expect(r).toEqual({ ok: true, provider: "smtp2go", messageId: "1x-abc" });
  });

  it("SMTP2GO refusals (200 with failures) fall back to Brevo", async () => {
    const f = vi.fn(async (url: string) =>
      url.includes("smtp2go")
        ? new Response(JSON.stringify({ data: { succeeded: 0, failed: 1, failures: ["sender not verified"] } }), { status: 200 })
        : new Response(JSON.stringify({ messageId: "<brevo-2>" }), { status: 201 }),
    ) as unknown as typeof fetch;
    const r = await deliver(mail, { env: env({ MAIL_PROVIDER: "smtp2go", SMTP2GO_API_KEY: "api-x", SMTP2GO_API_URL: "https://eu-api.smtp2go.com/v3" }), mailer: null, fetch: f, smtp2goRoom: room });
    expect(r).toEqual({ ok: true, provider: "brevo", messageId: "<brevo-2>" });
  });

  it("hands over to Brevo when the SMTP2GO plan limit is (almost) used up", async () => {
    const f = okFetch();
    const r = await deliver(mail, { env: env({ MAIL_PROVIDER: "smtp2go", SMTP2GO_API_KEY: "api-x", SMTP2GO_API_URL: "https://eu-api.smtp2go.com/v3" }), mailer: null, fetch: f, smtp2goRoom: async () => false });
    expect(r).toEqual({ ok: true, provider: "brevo", messageId: "<brevo-1>" });
    expect((f as unknown as { mock: { calls: [string][] } }).mock.calls[0][0]).toContain("brevo.test");
  });
});
