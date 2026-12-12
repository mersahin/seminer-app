import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getEnv, type AppEnv } from "./env";
import { getDb } from "@/db";
import { log } from "./log";
import { smtp2goHasRoom, smtp2goUsage } from "./smtp2go-quota";

/**
 * One place that hands an email to a provider.
 *
 * MAIL_PROVIDER picks the primary provider:
 *  - "smtp2go": SMTP2GO HTTP API (EU endpoint by default). Click tracking is off unless enabled on
 *    the API key, so links stay exactly as written.
 *  - "cloudflare": Cloudflare Email Sending (Workers `send_email` binding MAILER), links untouched.
 *  - anything else: Brevo (default). Brevo rewrites every link to its shared tracking domain
 *    (…sendibt2.com/tr/cl/…), which Outlook/Hotmail and company Exchange filters treat as a spam
 *    signal and Brevo cannot switch off.
 * If the primary provider refuses a message we fall back to Brevo so the email still goes out.
 * SMTP2GO also hands over to Brevo shortly before its plan limit (see smtp2go-quota.ts).
 */

export type MailAddress = { email: string; name?: string };
export type MailAttachment = { name: string; contentBase64: string; type: string };
export type OutgoingMail = {
  from: MailAddress;
  to: MailAddress;
  replyTo?: string | null;
  subject: string;
  html: string;
  text: string;
  attachments?: MailAttachment[];
  /** Extra headers (List-Unsubscribe …). */
  headers?: Record<string, string>;
  /** Brevo tags (ignored by Cloudflare). */
  tags?: string[];
  /** Our email_messages id, sent to Brevo so its webhook can match delivery events. */
  emailMessageId?: string;
};
export type MailResult =
  | { ok: true; provider: Provider; messageId: string | null }
  | { ok: false; status: "skipped"; reason: string };

type CfAddress = string | { email: string; name: string };
export type CfMailer = {
  send(m: {
    to: CfAddress;
    from: CfAddress;
    replyTo?: CfAddress;
    subject: string;
    html?: string;
    text?: string;
    attachments?: { content: string; filename: string; type: string; disposition: "attachment" | "inline" }[];
    headers?: Record<string, string>;
  }): Promise<{ messageId: string }>;
};

export type TransportDeps = {
  env?: AppEnv;
  mailer?: CfMailer | null;
  fetch?: typeof fetch;
  /** Whether the SMTP2GO plan still has room (default: counts our own sends). */
  smtp2goRoom?: () => Promise<boolean>;
};

/** True unless we know the SMTP2GO plan limit is (almost) used up. Errors count as "room". */
async function smtp2goRoomDefault(env: AppEnv): Promise<boolean> {
  try {
    const u = await smtp2goUsage(getDb(), new Date(), env);
    if (smtp2goHasRoom(u)) return true;
    log.error("smtp2go plan limit reached, sending via Brevo", { ...u });
    return false;
  } catch (e) {
    log.error("smtp2go usage check failed", { error: e });
    return true;
  }
}

function cfMailer(): CfMailer | null {
  try {
    const env = getCloudflareContext().env as unknown as Record<string, unknown>;
    const m = env.MAILER as CfMailer | undefined;
    return m && typeof m.send === "function" ? m : null;
  } catch {
    return null;
  }
}

export const PROVIDERS = ["brevo", "smtp2go", "cloudflare"] as const;
export type Provider = (typeof PROVIDERS)[number];
export const isProvider = (v: unknown): v is Provider => typeof v === "string" && (PROVIDERS as readonly string[]).includes(v);

export function mailProvider(env: AppEnv = getEnv()): Provider {
  return isProvider(env.MAIL_PROVIDER) ? env.MAIL_PROVIDER : "brevo";
}

const fmt = (a: MailAddress) => (a.name ? `${a.name.replace(/[<>"\r\n]/g, "")} <${a.email}>` : a.email);

async function viaSmtp2go(env: AppEnv, f: typeof fetch, m: OutgoingMail): Promise<string | null> {
  const headers = Object.entries(cfHeaders(m.headers) ?? {}).map(([header, value]) => ({ header, value }));
  if (m.replyTo) headers.push({ header: "Reply-To", value: m.replyTo });
  const res = await f(`${env.SMTP2GO_API_URL}/email/send`, {
    method: "POST",
    headers: { "X-Smtp2go-Api-Key": env.SMTP2GO_API_KEY!, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: fmt(m.from),
      to: [fmt(m.to)],
      subject: m.subject,
      html_body: m.html,
      text_body: m.text,
      custom_headers: headers.length ? headers : undefined,
      attachments: m.attachments?.map((a) => ({ filename: a.name, fileblob: a.contentBase64, mimetype: a.type })),
      fastaccept: true,
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { data?: { succeeded?: number; failed?: number; failures?: unknown[]; email_id?: string; error?: string } };
  const d = body.data ?? {};
  // SMTP2GO answers 200 even when the message was refused. With fastaccept a good answer carries
  // only email_id; otherwise succeeded/failures.
  if (!res.ok || (!d.email_id && !d.succeeded) || (d.failures?.length ?? 0) > 0) throw new Error(`SMTP2GO ${res.status}: ${d.error ?? JSON.stringify(d.failures ?? []).slice(0, 200)}`);
  return d.email_id ?? null;
}

const cfAddr = (a: MailAddress): CfAddress => (a.name ? { email: a.email, name: a.name } : a.email);

/** Headers Cloudflare lets us set; others (X-Mailin-*) are Brevo-only. */
function cfHeaders(h: Record<string, string> | undefined) {
  if (!h) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) if (!/^x-mailin/i.test(k)) out[k] = v;
  return Object.keys(out).length ? out : undefined;
}

async function viaCloudflare(mailer: CfMailer, m: OutgoingMail): Promise<string | null> {
  const r = await mailer.send({
    from: cfAddr(m.from),
    to: cfAddr(m.to),
    replyTo: m.replyTo ? m.replyTo : undefined,
    subject: m.subject,
    html: m.html,
    text: m.text,
    attachments: m.attachments?.map((a) => ({ content: a.contentBase64, filename: a.name, type: a.type, disposition: "attachment" as const })),
    headers: cfHeaders(m.headers),
  });
  return r?.messageId ?? null;
}

async function viaBrevo(env: AppEnv, f: typeof fetch, m: OutgoingMail): Promise<string | null> {
  const headers: Record<string, string> = { ...(m.headers ?? {}) };
  if (m.emailMessageId) headers["X-Mailin-custom"] = JSON.stringify({ emailMessageId: m.emailMessageId });
  const res = await f(`${env.BREVO_API_URL}/v3/smtp/email`, {
    method: "POST",
    headers: { "api-key": env.BREVO_API_KEY!, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: m.from,
      to: [m.to],
      replyTo: m.replyTo ? { email: m.replyTo } : undefined,
      subject: m.subject,
      htmlContent: m.html,
      textContent: m.text,
      attachment: m.attachments?.map((a) => ({ name: a.name, content: a.contentBase64 })),
      tags: m.tags,
      headers: Object.keys(headers).length ? headers : undefined,
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { messageId?: string; message?: string };
  if (!res.ok) throw new Error(`Brevo ${res.status}: ${body.message ?? "error"}`);
  return body.messageId ?? null;
}

/** Sends one email. Throws when every configured provider failed; returns skipped when none is configured. */
export async function deliver(m: OutgoingMail, deps: TransportDeps = {}): Promise<MailResult> {
  const env = deps.env ?? getEnv();
  const f = deps.fetch ?? fetch;
  if (!m.from.email) return { ok: false, status: "skipped", reason: "sender missing" };
  const brevoReady = !!env.BREVO_API_KEY;

  const primary = mailProvider(env);
  if (primary === "cloudflare") {
    const mailer = deps.mailer === undefined ? cfMailer() : deps.mailer;
    if (mailer) {
      try {
        return { ok: true, provider: "cloudflare", messageId: await viaCloudflare(mailer, m) };
      } catch (e) {
        const code = e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : undefined;
        log.error("cloudflare email failed", { code, error: e, fallback: brevoReady ? "brevo" : "none" });
        if (!brevoReady) throw e;
      }
    } else {
      log.error("MAIL_PROVIDER=cloudflare but no MAILER binding", { fallback: brevoReady ? "brevo" : "none" });
    }
  } else if (primary === "smtp2go") {
    // Over the plan limit SMTP2GO rejects mail (often only later, after fastaccept), so switch to
    // Brevo before we get there. Without Brevo we still try SMTP2GO.
    const room = !brevoReady || (await (deps.smtp2goRoom ?? (() => smtp2goRoomDefault(env)))());
    if (env.SMTP2GO_API_KEY && room) {
      try {
        return { ok: true, provider: "smtp2go", messageId: await viaSmtp2go(env, f, m) };
      } catch (e) {
        log.error("smtp2go email failed", { error: e, fallback: brevoReady ? "brevo" : "none" });
        if (!brevoReady) throw e;
      }
    } else if (!env.SMTP2GO_API_KEY) {
      log.error("MAIL_PROVIDER=smtp2go but no SMTP2GO_API_KEY", { fallback: brevoReady ? "brevo" : "none" });
    }
  }

  if (!brevoReady) return { ok: false, status: "skipped", reason: "no email provider configured" };
  return { ok: true, provider: "brevo", messageId: await viaBrevo(env, f, m) };
}
