import { eq } from "drizzle-orm";
import type { DB } from "@/db";
import { emailMessages, registrations, type seminars, type tenants } from "@/db/schema";
import { buildIcs } from "./calendar";
import { getEnv } from "./env";
import { log } from "./log";
import { maskEmail } from "./privacy";
import { fill, t, type Dict } from "./i18n";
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

/** Subject and copy per email kind: every reminder has its own angle so the sequence does not repeat itself. */
export function emailCopy(kind: EmailKind, d: Dict, title: string) {
  const v = { title };
  switch (kind) {
    case "reminder_5d":
      return { subject: fill(d.reminderSubject5, v), intro: fill(d.reminderBody5, v), extra: d.reminderExtra5, button: d.emailButton };
    case "reminder_3d":
      return { subject: fill(d.reminderSubject3, v), intro: fill(d.reminderBody3, v), extra: d.reminderExtra3, button: d.emailButton };
    case "reminder_24h":
      return { subject: fill(d.reminderSubject24, v), intro: fill(d.reminderBody24, v), extra: d.reminderExtra24, button: d.emailButton };
    case "reminder_1h":
      return { subject: fill(d.reminderSubject1, v), intro: fill(d.reminderBody1, v), extra: d.reminderExtra1, button: d.emailButton };
    case "reminder_waiting":
      return { subject: fill(d.waitingSubject, v), intro: fill(d.waitingBody, v), extra: d.waitingExtra, button: d.waitingButton };
    case "reminder_missed":
      return { subject: fill(d.missedSubject, v), intro: fill(d.missedBody, v), extra: d.missedExtra, button: d.missedButton };
    case "starting_now":
      return { subject: fill(d.startingSubject, v), intro: fill(d.startingBody, v), extra: null, button: d.startingButton };
    default:
      return { subject: fill(d.emailSubject, v), intro: fill(d.emailBody, v), extra: null, button: d.emailButton };
  }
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

  const c = emailCopy(kind, d, seminar.title);
  const { subject, intro, extra, button } = c;
  const shareUrl = kind === "reminder_3d" ? `${appUrl}/s/${seminar.slug}` : null;
  const showWhen = kind !== "reminder_waiting" && kind !== "reminder_missed";
  const wa = (kind === "confirmation" || kind === "resend") && seminar.whatsappChannelUrl ? seminar.whatsappChannelUrl : null;

  const html = `<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:12px;padding:32px">
<tr><td>
<p style="font-size:16px">${esc(fill(d.emailHello, { name: r.firstName }))}</p>
<p style="font-size:16px">${esc(intro)}</p>
${extra ? `<p style="font-size:16px">${esc(extra)}${shareUrl ? ` <a href="${esc(shareUrl)}" style="color:#c8553d">${esc(shareUrl.replace(/^https?:\/\//, ""))}</a>` : ""}</p>` : ""}
${showWhen ? `<p style="font-size:14px;color:#52525b;margin:24px 0 4px">${esc(d.emailWhen)}</p>
<p style="font-size:16px;font-weight:bold;margin:0">${esc(whenBase)}</p>
${whenLocal ? `<p style="font-size:15px;margin:4px 0 0">${esc(whenLocal)}</p>` : ""}` : ""}
${!showWhen || kind === "starting_now" ? "" : `<p style="font-size:15px;margin-top:24px">${esc(fill(d.emailLinkIntro, { min: seminar.meetingOpensBeforeMin }))}</p>`}
<p style="margin:24px 0"><a href="${esc(link)}" style="background:#c8553d;color:#fff;text-decoration:none;padding:14px 24px;border-radius:8px;font-weight:bold;display:inline-block">${esc(button)}</a></p>
<p style="font-size:13px;color:#52525b;word-break:break-all">${esc(link)}</p>
${kind === "confirmation" || kind === "resend" ? `<p style="font-size:14px">${esc(d.emailCalendar)}</p>` : ""}
${wa ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0;background:#f0faf3;border-radius:10px"><tr><td style="padding:18px 20px">
<p style="font-size:15px;font-weight:bold;margin:0 0 6px">${esc(d.whatsappChannelTitle)}</p>
<p style="font-size:14px;margin:0 0 14px;color:#3f3f46">${esc(d.whatsappChannelText)}</p>
<a href="${esc(wa)}" style="background:#25d366;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:bold;display:inline-block;font-size:14px">${esc(d.whatsappChannelButton)}</a>
</td></tr></table>` : ""}
<hr style="border:none;border-top:1px solid #e4e4e7;margin:24px 0">
<p style="font-size:12px;color:#71717a">${esc(d.emailFooter)} ${esc(tenant.name)}<br>
<a href="${appUrl}/impressum" style="color:#71717a">Impressum</a> · <a href="${appUrl}/datenschutz" style="color:#71717a">Datenschutz</a></p>
</td></tr></table></td></tr></table></body></html>`;

  const text = [
    fill(d.emailHello, { name: r.firstName }),
    "",
    intro,
    ...(extra ? ["", shareUrl ? `${extra} ${shareUrl}` : extra] : []),
    ...(showWhen ? ["", `${d.emailWhen}: ${whenBase}`, whenLocal ?? "", "", fill(d.emailLinkIntro, { min: seminar.meetingOpensBeforeMin })] : ["", button + ":"]),
    link,
    ...(wa ? ["", `${d.whatsappChannelTitle}: ${wa}`] : []),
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
