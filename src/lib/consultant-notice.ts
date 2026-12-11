import { and, eq, inArray, isNull } from "drizzle-orm";
import type { DB } from "@/db";
import { consultants, emailMessages, registrations, seminars, type tenants } from "@/db/schema";
import { audit } from "./audit";
import { layoutFor, senderFor } from "./email";
import { fillHtml, fillSubject, htmlToText, resolveTemplate, type TemplateVars } from "./email-templates";
import { getEnv } from "./env";
import { fill, t } from "./i18n";
import { log } from "./log";
import { maskEmail } from "./privacy";
import { formatInZone } from "./time";

type Tenant = typeof tenants.$inferSelect;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
type Seminar = typeof seminars.$inferSelect;
type Consultant = Pick<typeof consultants.$inferSelect, "id" | "name" | "email" | "code">;
export type NoticeRegistration = Pick<
  typeof registrations.$inferSelect,
  "id" | "firstName" | "lastName" | "email" | "phone" | "contactConsent" | "whatsappConsent"
>;

/** How the people reached the consultant: own invite link, automatic pool pick, or an admin's assignment. */
export type NoticeVia = "link" | "pool" | "manual";

/** Template for this seminar (seminar override, tenant default, built-in), including the off switch. */
export function consultantNoticeTemplate(tenant: Tenant, seminar: Seminar) {
  return resolveTemplate("consultant_notice", seminar.locale, tenant.emailTemplates, seminar.emailTemplates);
}

/**
 * Placeholder values for the consultant notice: who is new, how they came, and contact details only for
 * people who ticked the optional contact consent (DSGVO data minimisation: the others by name only).
 */
export function consultantVars(args: { tenant: Tenant; seminar: Seminar; consultant: Consultant; people: NoticeRegistration[]; via: NoticeVia }): TemplateVars {
  const { tenant, seminar, consultant, people, via } = args;
  const d = t(seminar.locale);
  const full = (p: NoticeRegistration) => `${p.firstName} ${p.lastName}`.trim();
  const name = people.length === 1 ? full(people[0]) : fill(d.consultantMore, { first: full(people[0]), n: people.length - 1 });
  const date = `${formatInZone(seminar.startsAt, seminar.timezone, seminar.locale)} (${d.whenGermany})`;
  const first = consultant.name.split(/\s+/)[0] || consultant.name;
  const link = `${getEnv().APP_URL}/s/${seminar.slug}/${consultant.code}`;
  const viaText = via === "link" ? d.consultantViaLink : via === "pool" ? d.consultantViaPool : d.consultantViaManual;
  const rows = people.map((p) => {
    const ok = p.contactConsent;
    return {
      name: full(p),
      email: ok ? p.email : d.consultantHidden,
      phone: ok ? p.phone || "–" : d.consultantHidden,
      consent: ok ? d.consultantYes : d.consultantNo,
      wa: p.whatsappConsent && p.phone ? d.consultantYes : d.consultantNo,
    };
  });
  const td = 'style="padding:6px 8px;border-bottom:1px solid #e4e4e7;font-size:14px;vertical-align:top"';
  const th = 'style="padding:6px 8px;border-bottom:2px solid #e4e4e7;font-size:12px;text-align:left;color:#52525b"';
  const tableHtml = `<table width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;border-collapse:collapse">
<tr><th ${th}>${esc(d.consultantColName)}</th><th ${th}>${esc(d.consultantColEmail)}</th><th ${th}>${esc(d.consultantColPhone)}</th><th ${th}>${esc(d.consultantColConsent)}</th><th ${th}>${esc(d.consultantColWhatsapp)}</th></tr>
${rows.map((r) => `<tr><td ${td}><b>${esc(r.name)}</b></td><td ${td}>${esc(r.email)}</td><td ${td}>${esc(r.phone)}</td><td ${td}>${esc(r.consent)}</td><td ${td}>${esc(r.wa)}</td></tr>`).join("\n")}
</table>`;
  const tableText = rows
    .map((r) => `- ${r.name} | ${d.consultantColEmail}: ${r.email} | ${d.consultantColPhone}: ${r.phone} | ${d.consultantColConsent}: ${r.consent} | ${d.consultantColWhatsapp}: ${r.wa}`)
    .join("\n");
  const hidden = people.some((p) => !p.contactConsent);
  return {
    consultant: { text: first },
    name: { text: name },
    count: { text: String(people.length) },
    title: { text: seminar.title },
    date: { text: date },
    link: { text: link },
    via: { text: viaText },
    participants: { text: tableText, html: tableHtml },
    consent_note: { text: hidden ? d.consultantExtra : "", html: hidden ? `<p style="font-size:14px;color:#3f3f46">${esc(d.consultantExtra)}</p>` : "" },
    brand: { text: tenant.name },
  };
}

export function renderConsultantNotice(args: {
  tenant: Tenant;
  seminar: Seminar;
  consultant: Consultant;
  people: NoticeRegistration[];
  via: NoticeVia;
  /** Editor test: use this template instead of the stored one. */
  override?: { subject: string; html: string };
}) {
  const tpl = args.override ?? consultantNoticeTemplate(args.tenant, args.seminar);
  const vars = consultantVars(args);
  const body = fillHtml(tpl.html, vars);
  return { subject: fillSubject(tpl.subject, vars), html: layoutFor(args.tenant, args.seminar.locale, body), text: htmlToText(body), link: vars.link.text };
}

/** Example data for the template preview and the "send me a test" button. */
export function sampleConsultantNotice(locale: string): { consultant: Consultant; people: NoticeRegistration[] } {
  const de = locale === "de";
  return {
    consultant: { id: "x", name: de ? "Max Berater" : "Ahmet Danışman", email: null, code: "ornek" },
    people: [
      { id: "1", firstName: de ? "Maria" : "Ayşe", lastName: de ? "Muster" : "Örnek", email: "ornek@example.com", phone: "+49 170 0000000", contactConsent: true, whatsappConsent: true },
      { id: "2", firstName: de ? "Jonas" : "Mehmet", lastName: de ? "Beispiel" : "Deneme", email: "gizli@example.com", phone: null, contactConsent: false, whatsappConsent: false },
    ],
  };
}

async function brevoSend(
  tenant: Tenant,
  to: { email: string; name?: string },
  m: { subject: string; html: string; text: string },
  tags: string[],
  emailMessageId?: string,
): Promise<{ ok: boolean; status: string; messageId?: string }> {
  const env = getEnv();
  const sender = senderFor(tenant);
  if (!env.BREVO_API_KEY || !sender.email) return { ok: false, status: "skipped" };
  const res = await fetch(`${env.BREVO_API_URL}/v3/smtp/email`, {
    method: "POST",
    headers: { "api-key": env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender,
      to: [to],
      replyTo: tenant.replyToEmail ? { email: tenant.replyToEmail } : undefined,
      subject: m.subject,
      htmlContent: m.html,
      textContent: m.text,
      tags,
      headers: emailMessageId ? { "X-Mailin-custom": JSON.stringify({ emailMessageId }) } : undefined,
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { message?: string; messageId?: string };
  if (!res.ok) throw new Error(`Brevo ${res.status}: ${body.message ?? "error"}`);
  return { ok: true, status: "sent", messageId: body.messageId };
}

/** "Send me a test" from the template editor: sample data, goes to the admin only. */
export async function sendConsultantNoticeTest(args: {
  tenant: Tenant;
  seminar: Seminar;
  to: string;
  override?: { subject: string; html: string };
}): Promise<{ ok: boolean; error?: string }> {
  const sample = sampleConsultantNotice(args.seminar.locale);
  const m = renderConsultantNotice({ tenant: args.tenant, seminar: args.seminar, ...sample, via: "pool", override: args.override });
  try {
    const r = await brevoSend(args.tenant, { email: args.to }, { ...m, subject: `[TEST] ${m.subject}` }, ["test", "consultant_notice"]);
    return r.ok ? { ok: true } : { ok: false, error: "Brevo anahtarı veya gönderen adresi yok (test ortamında e-posta gönderilmez)." };
  } catch (e) {
    log.error("consultant notice test failed", { error: e });
    return { ok: false, error: e instanceof Error ? e.message : "Gönderilemedi." };
  }
}

/**
 * Tells consultants about registrations that just reached them. One email per consultant (a bulk
 * assignment becomes one summary). Never throws: a failed notice must not break a registration or
 * an admin action. Skips consultants without an email address, deleted or inactive ones, and
 * languages where the admin switched the notice off. Queries run one after another (Workers limit).
 */
export async function notifyConsultants(
  db: DB,
  args: { tenant: Tenant; seminarId: string; registrationIds: string[]; via: NoticeVia },
): Promise<{ sent: number; skipped: number; failed: number }> {
  const out = { sent: 0, skipped: 0, failed: 0 };
  const { tenant, via } = args;
  const ids = [...new Set(args.registrationIds)].slice(0, 2000);
  if (ids.length === 0) return out;
  try {
    const [seminar] = await db
      .select()
      .from(seminars)
      .where(and(eq(seminars.id, args.seminarId), eq(seminars.tenantId, tenant.id)))
      .limit(1);
    if (!seminar || consultantNoticeTemplate(tenant, seminar).off) return out;
    const rows = await db
      .select({
        r: {
          id: registrations.id,
          firstName: registrations.firstName,
          lastName: registrations.lastName,
          email: registrations.email,
          phone: registrations.phone,
          contactConsent: registrations.contactConsent,
          whatsappConsent: registrations.whatsappConsent,
        },
        c: { id: consultants.id, name: consultants.name, email: consultants.email, code: consultants.code },
      })
      .from(registrations)
      .innerJoin(consultants, eq(consultants.id, registrations.consultantId))
      .where(
        and(
          eq(registrations.tenantId, tenant.id),
          eq(registrations.seminarId, seminar.id),
          inArray(registrations.id, ids),
          eq(consultants.active, true),
          isNull(consultants.deletedAt),
        ),
      );
    const byConsultant = new Map<string, { consultant: Consultant; people: NoticeRegistration[] }>();
    for (const row of rows) {
      const g = byConsultant.get(row.c.id) ?? { consultant: row.c, people: [] };
      g.people.push(row.r);
      byConsultant.set(row.c.id, g);
    }
    for (const { consultant, people } of byConsultant.values()) {
      const to = consultant.email?.trim();
      if (!to) {
        out.skipped++;
        continue;
      }
      const m = renderConsultantNotice({ tenant, seminar, consultant, people, via });
      // Logged for "Gönderilenler" and delivery tracking; tied to the first participant so it is purged with that registration.
      const [msg] = await db
        .insert(emailMessages)
        .values({ tenantId: tenant.id, registrationId: people[0].id, kind: "consultant_notice", status: "queued", toEmail: to, subject: m.subject, bodyHtml: m.html })
        .returning({ id: emailMessages.id });
      try {
        const r = await brevoSend(tenant, { email: to, name: consultant.name }, m, ["consultant_notice", `seminar:${seminar.slug}`], msg.id);
        await db
          .update(emailMessages)
          .set(r.ok ? { status: "sent", providerMessageId: r.messageId ?? null, sentAt: new Date() } : { status: "skipped", error: "BREVO_API_KEY or sender missing" })
          .where(eq(emailMessages.id, msg.id));
        if (r.ok) out.sent++;
        else {
          out.skipped++;
          log.info("consultant notice dry-run (no Brevo key)", { to: maskEmail(to), count: people.length, subject: m.subject });
        }
        await audit({
          actor: { type: "system", tenantId: tenant.id },
          action: r.ok ? "consultant.notified" : "consultant.notify_skipped",
          entityType: "consultant",
          entityId: consultant.id,
          details: { seminarId: seminar.id, via, count: people.length },
        });
      } catch (e) {
        out.failed++;
        await db
          .update(emailMessages)
          .set({ status: "failed", error: e instanceof Error ? e.message.slice(0, 500) : "error" })
          .where(eq(emailMessages.id, msg.id))
          .catch(() => {});
        log.error("consultant notice failed", { to: maskEmail(to), error: e });
        await audit({
          actor: { type: "system", tenantId: tenant.id },
          action: "consultant.notify_failed",
          level: "error",
          entityType: "consultant",
          entityId: consultant.id,
          details: { seminarId: seminar.id, via, count: people.length, error: e instanceof Error ? e.message.slice(0, 300) : "error" },
        });
      }
    }
  } catch (e) {
    log.error("notifyConsultants failed", { error: e });
  }
  return out;
}
