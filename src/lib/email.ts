import { eq } from "drizzle-orm";
import type { DB } from "@/db";
import { consultants, emailMessages, registrations, type seminars, type tenants } from "@/db/schema";
import { buildIcs } from "./calendar";
import { getEnv } from "./env";
import { log } from "./log";
import { maskEmail } from "./privacy";
import { t } from "./i18n";
import {
  dateBoxHtml,
  fillHtml,
  fillSubject,
  htmlToText,
  resolveTemplate,
  whatsappBoxHtml,
  wrapLayout,
  type TemplateVars,
} from "./email-templates";
import type { Registration } from "./registration";
import { formatInZone, isValidTimeZone, sameOffset } from "./time";

type Seminar = typeof seminars.$inferSelect;
type Tenant = typeof tenants.$inferSelect;
export type EmailKind = (typeof emailMessages.$inferInsert)["kind"];

export function personalLink(token: string) {
  return `${getEnv().APP_URL}/j/${token}`;
}

export { TEMPLATE_KINDS, type TemplateKind } from "./email-templates";

/**
 * Placeholder values for one participant email. Shared by sending, the admin preview and the test email.
 */
export function participantVars(args: { tenant: Tenant; seminar: Seminar; registration: Registration; consultantName?: string | null }): TemplateVars {
  const { tenant, seminar, registration: r } = args;
  const d = t(seminar.locale);
  const appUrl = getEnv().APP_URL;
  const whenBase = `${formatInZone(seminar.startsAt, seminar.timezone, seminar.locale)} (${d.whenGermany})`;
  const tz = isValidTimeZone(r.timezone) ? r.timezone : null;
  const whenLocal =
    tz && !sameOffset(seminar.startsAt, tz, seminar.timezone) ? `${formatInZone(seminar.startsAt, tz, seminar.locale)} (${d.whenLocal}, ${tz})` : null;
  const link = personalLink(r.token);
  const wa = seminar.whatsappChannelUrl || tenant.whatsappChannelUrl || null;
  return {
    name: { text: r.firstName },
    full_name: { text: `${r.firstName} ${r.lastName ?? ""}`.trim() },
    title: { text: seminar.title },
    date: { text: whenBase },
    date_local: { text: whenLocal ?? "" },
    date_box: { text: [whenBase, whenLocal].filter(Boolean).join("\n"), html: dateBoxHtml(d, whenBase, whenLocal) },
    link: { text: link },
    open_min: { text: String(seminar.meetingOpensBeforeMin) },
    share_link: { text: `${appUrl}/s/${seminar.slug}` },
    consultant: { text: args.consultantName ?? "" },
    whatsapp_link: { text: wa ?? "" },
    whatsapp_box: { text: wa ?? "", html: whatsappBoxHtml(d, wa) },
    brand: { text: tenant.name },
  };
}

/** Wrap a filled body in the fixed layout with the legal footer. */
export function layoutFor(tenant: Tenant, locale: string, bodyHtml: string): string {
  return wrapLayout(bodyHtml, { text: t(locale).emailFooter, appUrl: getEnv().APP_URL ?? "", brand: tenant.name });
}

export function renderEmail(args: {
  tenant: Tenant;
  seminar: Seminar;
  registration: Registration;
  kind: EmailKind;
  consultantName?: string | null;
  /** Editor test: use this template instead of the stored one. */
  override?: { subject: string; html: string };
}) {
  const { tenant, seminar, registration: r, kind } = args;
  const tpl = args.override ?? resolveTemplate(kind, seminar.locale, tenant.emailTemplates, seminar.emailTemplates);
  const vars = participantVars(args);
  const body = fillHtml(tpl.html, vars);
  const html = layoutFor(tenant, seminar.locale, body);
  const text = htmlToText(body);
  return { subject: fillSubject(tpl.subject, vars), html, text, link: personalLink(r.token) };
}

/** Sender shown to recipients: brand name only (legal company name appears solely in the Impressum). */
export function senderFor(tenant: Tenant) {
  const env = getEnv();
  return {
    email: tenant.senderEmail || env.EMAIL_FROM || null,
    name: tenant.senderName || tenant.name || env.EMAIL_FROM_NAME || "Seminer",
  };
}

/** Stand-in seminar for previews when no seminar exists yet. */
export function sampleSeminar(locale: string): Seminar {
  return {
    id: "00000000-0000-0000-0000-000000000000",
    slug: "ornek",
    title: locale === "de" ? "Immobilien in Deutschland" : "Almanya'da Ev Sahibi Olmak",
    description: "",
    locale,
    timezone: "Europe/Berlin",
    startsAt: new Date(Date.now() + 7 * 86_400_000),
    durationMinutes: 90,
    meetingOpensBeforeMin: 15,
    whatsappChannelUrl: null,
    emailTemplates: {},
  } as unknown as Seminar;
}

/** Example registration for previews and test emails (no DB row). */
export function sampleRegistration(locale: string): Registration {
  return {
    id: "00000000-0000-0000-0000-000000000000",
    firstName: locale === "de" ? "Maria" : "Ayşe",
    lastName: locale === "de" ? "Muster" : "Örnek",
    token: "ornek1",
    timezone: "Europe/Istanbul",
  } as Registration;
}

/**
 * Test email from the template editor: rendered exactly like the real one, sent to the admin only,
 * not stored in email_messages. Shows whether the copy reads well and whether it lands in the inbox.
 */
export async function sendTestEmail(args: {
  tenant: Tenant;
  seminar: Seminar;
  kind: EmailKind;
  to: string;
  override?: { subject: string; html: string };
}): Promise<{ ok: boolean; error?: string }> {
  const env = getEnv();
  const sender = senderFor(args.tenant);
  if (!env.BREVO_API_KEY || !sender.email) return { ok: false, error: "Brevo anahtarı veya gönderen adresi yok (test ortamında e-posta gönderilmez)." };
  const { subject, html, text } = renderEmail({ tenant: args.tenant, seminar: args.seminar, registration: sampleRegistration(args.seminar.locale), kind: args.kind, override: args.override, consultantName: "Elif Örnek" });
  try {
    const res = await fetch(`${env.BREVO_API_URL}/v3/smtp/email`, {
      method: "POST",
      headers: { "api-key": env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender,
        to: [{ email: args.to }],
        replyTo: args.tenant.replyToEmail ? { email: args.tenant.replyToEmail } : undefined,
        subject: `[TEST] ${subject}`,
        htmlContent: html,
        textContent: text,
        tags: ["test", args.kind],
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    if (!res.ok) return { ok: false, error: `Brevo ${res.status}: ${body.message ?? "hata"}` };
    return { ok: true };
  } catch (e) {
    log.error("test email failed", { kind: args.kind, error: e });
    return { ok: false, error: "Gönderilemedi (ağ hatası)." };
  }
}

export async function sendRegistrationEmail(
  db: DB,
  args: { tenant: Tenant; seminar: Seminar; registration: Registration; kind: EmailKind },
): Promise<{ ok: boolean; status: string }> {
  const env = getEnv();
  const { tenant, seminar, registration: r, kind } = args;
  // {consultant} costs one lookup, so only when the template uses it.
  const tplHtml = resolveTemplate(kind, seminar.locale, tenant.emailTemplates, seminar.emailTemplates);
  let consultantName: string | null = null;
  if (r.consultantId && /\{consultant\}/.test(tplHtml.html + tplHtml.subject)) {
    const [c] = await db.select({ name: consultants.name }).from(consultants).where(eq(consultants.id, r.consultantId)).limit(1);
    consultantName = c?.name ?? null;
  }
  const { subject, html, text, link } = renderEmail({ ...args, consultantName });
  const { email: senderEmail, name: senderName } = senderFor(tenant);
  if (kind !== "resend" && tplHtml.off) {
    return { ok: true, status: "disabled" }; // switched off in the template editor (default or this seminar)
  }

  const [msg] = await db
    .insert(emailMessages)
    .values({ tenantId: tenant.id, registrationId: r.id, kind, status: "queued" })
    .onConflictDoNothing()
    .returning();
  if (!msg) return { ok: true, status: "already_sent" }; // reminder already sent

  const attachments =
    kind === "confirmation" || kind === "resend"
      ? [
          {
            name: "seminer.ics",
            content: Buffer.from(
              buildIcs({
                uid: `${r.id}@seminer-app`,
                title: seminar.title,
                description: seminar.description,
                url: link,
                start: seminar.startsAt,
                durationMinutes: seminar.durationMinutes,
                organizerName: senderName,
                organizerEmail: senderEmail ?? undefined,
              }),
            ).toString("base64"),
          },
        ]
      : undefined;

  if (!env.BREVO_API_KEY || !senderEmail) {
    log.info("email dry-run (no Brevo key)", { kind, to: maskEmail(r.email), subject, registrationId: r.id });
    await db.update(emailMessages).set({ status: "skipped", error: "BREVO_API_KEY or sender missing" }).where(eq(emailMessages.id, msg.id));
    return { ok: false, status: "skipped" };
  }

  const t0 = Date.now();
  try {
    const res = await fetch(`${env.BREVO_API_URL}/v3/smtp/email`, {
      method: "POST",
      headers: { "api-key": env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: r.email, name: `${r.firstName} ${r.lastName}` }],
        replyTo: tenant.replyToEmail ? { email: tenant.replyToEmail } : undefined,
        subject,
        htmlContent: html,
        textContent: text,
        attachment: attachments,
        tags: [kind, `seminar:${seminar.slug}`],
        headers: { "X-Mailin-custom": JSON.stringify({ emailMessageId: msg.id }) },
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { messageId?: string; message?: string };
    if (!res.ok) throw new Error(`Brevo ${res.status}: ${body.message ?? "error"}`);
    await db
      .update(emailMessages)
      .set({ status: "sent", providerMessageId: body.messageId ?? null, sentAt: new Date() })
      .where(eq(emailMessages.id, msg.id));
    await db.update(registrations).set({ lastEmailSentAt: new Date() }).where(eq(registrations.id, r.id));
    log.info("email sent", { kind, registrationId: r.id, ms: Date.now() - t0 });
    return { ok: true, status: "sent" };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    log.error("email send failed", { kind, to: maskEmail(r.email), registrationId: r.id, error: e });
    await db.update(emailMessages).set({ status: "failed", error }).where(eq(emailMessages.id, msg.id));
    return { ok: false, status: "failed" };
  }
}
