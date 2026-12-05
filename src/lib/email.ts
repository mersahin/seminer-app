import { eq } from "drizzle-orm";
import type { DB } from "@/db";
import { emailMessages, registrations, type seminars, type tenants } from "@/db/schema";
import { buildIcs } from "./calendar";
import { getEnv } from "./env";
import { log } from "./log";
import { maskEmail } from "./privacy";
import { fill, t } from "./i18n";
import type { Registration } from "./registration";
import { formatInZone, isValidTimeZone, sameOffset } from "./time";

type Seminar = typeof seminars.$inferSelect;
type Tenant = typeof tenants.$inferSelect;
export type EmailKind = (typeof emailMessages.$inferInsert)["kind"];

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function personalLink(token: string) {
  return `${getEnv().APP_URL}/j/${token}`;
}

export function renderEmail(args: { tenant: Tenant; seminar: Seminar; registration: Registration; kind: EmailKind }) {
  const { tenant, seminar, registration: r, kind } = args;
  const d = t(seminar.locale);
  const link = personalLink(r.token);
  const appUrl = getEnv().APP_URL;
  const whenBase = `${formatInZone(seminar.startsAt, seminar.timezone, seminar.locale)} (${d.whenGermany})`;
  const tz = isValidTimeZone(r.timezone) ? r.timezone : null;
  const whenLocal =
    tz && !sameOffset(seminar.startsAt, tz, seminar.timezone)
      ? `${formatInZone(seminar.startsAt, tz, seminar.locale)} (${d.whenLocal}, ${tz})`
      : null;

  const subject =
    kind === "reminder_24h"
      ? fill(d.reminderSubject24, { title: seminar.title })
      : kind === "reminder_1h"
        ? fill(d.reminderSubject1, { title: seminar.title })
        : kind === "starting_now"
          ? fill(d.startingSubject, { title: seminar.title })
          : fill(d.emailSubject, { title: seminar.title });
  const intro =
    kind === "starting_now"
      ? fill(d.startingBody, { title: seminar.title })
      : kind.startsWith("reminder")
        ? fill(d.reminderBody, { title: seminar.title })
        : fill(d.emailBody, { title: seminar.title });
  const button = kind === "starting_now" ? d.startingButton : d.emailButton;

  const html = `<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:12px;padding:32px">
<tr><td>
<p style="font-size:16px">${esc(fill(d.emailHello, { name: r.firstName }))}</p>
<p style="font-size:16px">${esc(intro)}</p>
<p style="font-size:14px;color:#52525b;margin:24px 0 4px">${esc(d.emailWhen)}</p>
<p style="font-size:16px;font-weight:bold;margin:0">${esc(whenBase)}</p>
${whenLocal ? `<p style="font-size:15px;margin:4px 0 0">${esc(whenLocal)}</p>` : ""}
${kind === "starting_now" ? "" : `<p style="font-size:15px;margin-top:24px">${esc(fill(d.emailLinkIntro, { min: seminar.meetingOpensBeforeMin }))}</p>`}
<p style="margin:24px 0"><a href="${esc(link)}" style="background:#c8553d;color:#fff;text-decoration:none;padding:14px 24px;border-radius:8px;font-weight:bold;display:inline-block">${esc(button)}</a></p>
<p style="font-size:13px;color:#52525b;word-break:break-all">${esc(link)}</p>
${kind === "confirmation" || kind === "resend" ? `<p style="font-size:14px">${esc(d.emailCalendar)}</p>` : ""}
<hr style="border:none;border-top:1px solid #e4e4e7;margin:24px 0">
<p style="font-size:12px;color:#71717a">${esc(d.emailFooter)} ${esc(tenant.name)}<br>
<a href="${appUrl}/impressum" style="color:#71717a">Impressum</a> · <a href="${appUrl}/datenschutz" style="color:#71717a">Datenschutz</a></p>
</td></tr></table></td></tr></table></body></html>`;

  const text = [
    fill(d.emailHello, { name: r.firstName }),
    "",
    intro,
    "",
    `${d.emailWhen}: ${whenBase}`,
    whenLocal ?? "",
    "",
    fill(d.emailLinkIntro, { min: seminar.meetingOpensBeforeMin }),
    link,
  ].join("\n");

  return { subject, html, text, link };
}

export async function sendRegistrationEmail(
  db: DB,
  args: { tenant: Tenant; seminar: Seminar; registration: Registration; kind: EmailKind },
): Promise<{ ok: boolean; status: string }> {
  const env = getEnv();
  const { tenant, seminar, registration: r, kind } = args;
  const { subject, html, text, link } = renderEmail(args);
  const senderEmail = tenant.senderEmail ?? env.EMAIL_FROM;
  // Brand name only; the legal company name appears solely in the Impressum.
  const senderName = tenant.senderName || tenant.name || env.EMAIL_FROM_NAME || "Seminer";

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
                organizerEmail: senderEmail,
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
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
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
