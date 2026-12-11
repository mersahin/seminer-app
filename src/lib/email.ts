import { eq } from "drizzle-orm";
import type { DB } from "@/db";
import { emailMessages, registrations, type EmailTemplate, type seminars, type tenants } from "@/db/schema";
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
/** Kinds with an editable template: every registrant email plus the notice to the consultant (not stored in email_messages). */
export type TemplatableKind = EmailKind | "consultant_notice";

export const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function personalLink(token: string) {
  return `${getEnv().APP_URL}/j/${token}`;
}

/** Email kinds an admin can edit, in the order they reach a registrant. "resend" uses the confirmation copy. */
export const TEMPLATE_KINDS = [
  { kind: "confirmation", label: "Kayıt onayı (takvim dosyasıyla)" },
  { kind: "reminder_5d", label: "Hatırlatma: 5 gün kala" },
  { kind: "reminder_3d", label: "Hatırlatma: 3 gün kala (paylaşım linkiyle)" },
  { kind: "reminder_24h", label: "Hatırlatma: 1 gün kala" },
  { kind: "reminder_1h", label: "Hatırlatma: 1 saat kala" },
  { kind: "starting_now", label: "Başlıyoruz (giriş açılınca)" },
  { kind: "reminder_waiting", label: "Sizi bekliyoruz (katılmayanlara, seminer sırasında)" },
  { kind: "reminder_missed", label: "Sizi göremedik (katılmayanlara, randevu linkiyle)" },
  { kind: "consultant_notice", label: "Danışmana: yeni katılımcı bildirimi" },
] as const satisfies readonly { kind: TemplatableKind; label: string }[];

export type TemplateKind = (typeof TEMPLATE_KINDS)[number]["kind"];
export const TEMPLATE_FIELDS = ["subject", "intro", "extra", "button"] as const;
export const TEMPLATE_PLACEHOLDERS = ["{title}", "{name}", "{date}", "{consultant}", "{count}"] as const;

export function templateKey(locale: string, kind: TemplatableKind): string {
  return `${locale === "de" ? "de" : "tr"}:${kind === "resend" ? "confirmation" : kind}`;
}

type Copy = { subject: string; intro: string; extra: string | null; button: string };

/** Built-in copy per kind (placeholders not yet filled): every reminder has its own angle. */
export function defaultCopy(kind: TemplatableKind, d: Dict): Copy {
  switch (kind) {
    case "consultant_notice":
      return { subject: d.consultantSubject, intro: d.consultantBody, extra: d.consultantExtra, button: d.consultantButton };
    case "reminder_5d":
      return { subject: d.reminderSubject5, intro: d.reminderBody5, extra: d.reminderExtra5, button: d.emailButton };
    case "reminder_3d":
      return { subject: d.reminderSubject3, intro: d.reminderBody3, extra: d.reminderExtra3, button: d.emailButton };
    case "reminder_24h":
      return { subject: d.reminderSubject24, intro: d.reminderBody24, extra: d.reminderExtra24, button: d.emailButton };
    case "reminder_1h":
      return { subject: d.reminderSubject1, intro: d.reminderBody1, extra: d.reminderExtra1, button: d.emailButton };
    case "reminder_waiting":
      return { subject: d.waitingSubject, intro: d.waitingBody, extra: d.waitingExtra, button: d.waitingButton };
    case "reminder_missed":
      return { subject: d.missedSubject, intro: d.missedBody, extra: d.missedExtra, button: d.missedButton };
    case "starting_now":
      return { subject: d.startingSubject, intro: d.startingBody, extra: null, button: d.startingButton };
    default:
      return { subject: d.emailSubject, intro: d.emailBody, extra: null, button: d.emailButton };
  }
}

/**
 * Subject and copy for one email: the admin's template (Ayarlar > E-postalar) where a field is filled,
 * the built-in text otherwise. "-" as extra text removes the extra paragraph.
 */
export function emailCopy(
  kind: TemplatableKind,
  d: Dict,
  vars: { title: string; name?: string; date?: string; consultant?: string; count?: number },
  tpl?: EmailTemplate,
): Copy {
  const base = defaultCopy(kind, d);
  const pick = (k: keyof Copy) => {
    const own = tpl?.[k]?.trim();
    return own ? own : base[k];
  };
  const v = { title: vars.title, name: vars.name ?? "", date: vars.date ?? "", consultant: vars.consultant ?? "", count: vars.count ?? 1 };
  const one = (s: string) => fill(s, v).replace(/[\r\n]+/g, " ").trim();
  const extra = pick("extra");
  return {
    subject: one(pick("subject") ?? ""),
    intro: fill(pick("intro") ?? "", v).trim(),
    extra: extra && extra !== "-" ? fill(extra, v).trim() : null,
    button: one(pick("button") ?? ""),
  };
}

/** Paragraphs typed in the admin editor: blank line = new paragraph, single line break kept. */
export function paragraphs(text: string, style: string): string {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p style="${style}">${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("\n");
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

  const tpl = (tenant.emailTemplates ?? {})[templateKey(seminar.locale, kind)];
  const c = emailCopy(kind, d, { title: seminar.title, name: r.firstName, date: whenBase }, tpl);
  const { subject, intro, extra, button } = c;
  const shareUrl = kind === "reminder_3d" ? `${appUrl}/s/${seminar.slug}` : null;
  const showWhen = kind !== "reminder_waiting" && kind !== "reminder_missed";
  const wa = (kind === "confirmation" || kind === "resend") && seminar.whatsappChannelUrl ? seminar.whatsappChannelUrl : null;

  const html = `<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:12px;padding:32px">
<tr><td>
<p style="font-size:16px">${esc(fill(d.emailHello, { name: r.firstName }))}</p>
${paragraphs(intro, "font-size:16px")}
${extra ? paragraphs(extra, "font-size:16px") : ""}${shareUrl ? `<p style="font-size:16px"><a href="${esc(shareUrl)}" style="color:#c8553d">${esc(shareUrl.replace(/^https?:\/\//, ""))}</a></p>` : ""}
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
<a href="${appUrl}/impressum" style="color:#71717a">Impressum</a> · <a href="${appUrl}/datenschutz" style="color:#71717a">Datenschutz</a> · <a href="${appUrl}/erstinformation" style="color:#71717a">Erstinformation</a></p>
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

/** Sender shown to recipients: brand name only (legal company name appears solely in the Impressum). */
export function senderFor(tenant: Tenant) {
  const env = getEnv();
  return {
    email: tenant.senderEmail || env.EMAIL_FROM || null,
    name: tenant.senderName || tenant.name || env.EMAIL_FROM_NAME || "Seminer",
  };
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
export async function sendTestEmail(args: { tenant: Tenant; seminar: Seminar; kind: EmailKind; to: string }): Promise<{ ok: boolean; error?: string }> {
  const env = getEnv();
  const sender = senderFor(args.tenant);
  if (!env.BREVO_API_KEY || !sender.email) return { ok: false, error: "Brevo anahtarı veya gönderen adresi yok (test ortamında e-posta gönderilmez)." };
  const { subject, html, text } = renderEmail({ tenant: args.tenant, seminar: args.seminar, registration: sampleRegistration(args.seminar.locale), kind: args.kind });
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
  const { subject, html, text, link } = renderEmail(args);
  const { email: senderEmail, name: senderName } = senderFor(tenant);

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
