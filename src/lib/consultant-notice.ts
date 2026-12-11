import { and, eq, inArray, isNull } from "drizzle-orm";
import type { DB } from "@/db";
import { consultants, registrations, seminars, type tenants } from "@/db/schema";
import { audit } from "./audit";
import { emailCopy, esc, paragraphs, senderFor, templateKey } from "./email";
import { getEnv } from "./env";
import { fill, t } from "./i18n";
import { log } from "./log";
import { maskEmail } from "./privacy";
import { formatInZone } from "./time";

type Tenant = typeof tenants.$inferSelect;
type Seminar = typeof seminars.$inferSelect;
type Consultant = Pick<typeof consultants.$inferSelect, "id" | "name" | "email" | "code">;
export type NoticeRegistration = Pick<
  typeof registrations.$inferSelect,
  "id" | "firstName" | "lastName" | "email" | "phone" | "contactConsent" | "whatsappConsent"
>;

/** How the people reached the consultant: own invite link, automatic pool pick, or an admin's assignment. */
export type NoticeVia = "link" | "pool" | "manual";

/** True when the admin switched the consultant notice off in Ayarlar > E-postalar (per language). */
export function consultantNoticeOff(tenant: Tenant, locale: string): boolean {
  return !!(tenant.emailTemplates ?? {})[templateKey(locale, "consultant_notice")]?.off;
}

/**
 * The notice to a consultant: who is new, how they came, and contact details only for people who
 * ticked the optional contact consent (DSGVO data minimisation: the others are shown by name only).
 */
export function renderConsultantNotice(args: { tenant: Tenant; seminar: Seminar; consultant: Consultant; people: NoticeRegistration[]; via: NoticeVia }) {
  const { tenant, seminar, consultant, people, via } = args;
  const d = t(seminar.locale);
  const appUrl = getEnv().APP_URL;
  const full = (p: NoticeRegistration) => `${p.firstName} ${p.lastName}`.trim();
  const name = people.length === 1 ? full(people[0]) : fill(d.consultantMore, { first: full(people[0]), n: people.length - 1 });
  const date = `${formatInZone(seminar.startsAt, seminar.timezone, seminar.locale)} (${d.whenGermany})`;
  const first = consultant.name.split(/\s+/)[0] ?? consultant.name;
  const tpl = (tenant.emailTemplates ?? {})[templateKey(seminar.locale, "consultant_notice")];
  const c = emailCopy("consultant_notice", d, { title: seminar.title, name, date, consultant: first, count: people.length }, tpl);
  const link = `${appUrl}/s/${seminar.slug}/${consultant.code}`;
  const viaText = via === "link" ? d.consultantViaLink : via === "pool" ? d.consultantViaPool : d.consultantViaManual;
  const hasHidden = people.some((p) => !p.contactConsent);

  const rows = people.map((p) => {
    const ok = p.contactConsent;
    return {
      name: full(p),
      email: ok ? p.email : d.consultantHidden,
      phone: ok ? p.phone || "–" : d.consultantHidden,
      wa: p.whatsappConsent && p.phone ? d.consultantYes : d.consultantNo,
      consent: ok ? d.consultantYes : d.consultantNo,
    };
  });

  const td = 'style="padding:6px 8px;border-bottom:1px solid #e4e4e7;font-size:14px;vertical-align:top"';
  const th = 'style="padding:6px 8px;border-bottom:2px solid #e4e4e7;font-size:12px;text-align:left;color:#52525b"';
  const table = `<table width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;border-collapse:collapse">
<tr><th ${th}>${esc(d.consultantColName)}</th><th ${th}>${esc(d.consultantColEmail)}</th><th ${th}>${esc(d.consultantColPhone)}</th><th ${th}>${esc(d.consultantColConsent)}</th><th ${th}>${esc(d.consultantColWhatsapp)}</th></tr>
${rows.map((r) => `<tr><td ${td}><b>${esc(r.name)}</b></td><td ${td}>${esc(r.email)}</td><td ${td}>${esc(r.phone)}</td><td ${td}>${esc(r.consent)}</td><td ${td}>${esc(r.wa)}</td></tr>`).join("\n")}
</table>`;

  const html = `<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:12px;padding:32px">
<tr><td>
<p style="font-size:16px">${esc(fill(d.consultantHello, { consultant: first }))}</p>
${paragraphs(c.intro, "font-size:16px")}
<p style="font-size:14px;color:#52525b;margin:16px 0 4px">${esc(seminar.title)} · ${esc(date)}</p>
<p style="font-size:14px;color:#52525b;margin:0">${esc(d.consultantColVia)}: <b>${esc(viaText)}</b></p>
${table}
${c.extra && hasHidden ? paragraphs(c.extra, "font-size:14px;color:#3f3f46") : ""}
<p style="font-size:14px;margin-top:20px">${esc(d.consultantLinkIntro)}</p>
<p style="margin:12px 0"><a href="${esc(link)}" style="background:#c8553d;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold;display:inline-block">${esc(c.button)}</a></p>
<p style="font-size:13px;color:#52525b;word-break:break-all">${esc(link)}</p>
<hr style="border:none;border-top:1px solid #e4e4e7;margin:24px 0">
<p style="font-size:12px;color:#71717a">${esc(d.consultantFooter)}<br>${esc(tenant.name)}</p>
</td></tr></table></td></tr></table></body></html>`;

  const text = [
    fill(d.consultantHello, { consultant: first }),
    "",
    c.intro,
    "",
    `${seminar.title} · ${date}`,
    `${d.consultantColVia}: ${viaText}`,
    "",
    ...rows.map((r) => `- ${r.name} | ${d.consultantColEmail}: ${r.email} | ${d.consultantColPhone}: ${r.phone} | ${d.consultantColConsent}: ${r.consent} | ${d.consultantColWhatsapp}: ${r.wa}`),
    ...(c.extra && hasHidden ? ["", c.extra] : []),
    "",
    d.consultantLinkIntro,
    link,
    "",
    d.consultantFooter,
  ].join("\n");

  return { subject: c.subject, html, text, link };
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

async function brevoSend(tenant: Tenant, to: { email: string; name?: string }, m: { subject: string; html: string; text: string }, tags: string[]) {
  const env = getEnv();
  const sender = senderFor(tenant);
  if (!env.BREVO_API_KEY || !sender.email) return { ok: false as const, status: "skipped" };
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
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { message?: string };
  if (!res.ok) throw new Error(`Brevo ${res.status}: ${body.message ?? "error"}`);
  return { ok: true as const, status: "sent" };
}

/** "Send me a test" from the template editor: sample data, goes to the admin only. */
export async function sendConsultantNoticeTest(args: { tenant: Tenant; seminar: Seminar; to: string }): Promise<{ ok: boolean; error?: string }> {
  const sample = sampleConsultantNotice(args.seminar.locale);
  const m = renderConsultantNotice({ tenant: args.tenant, seminar: args.seminar, ...sample, via: "pool" });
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
    if (!seminar || consultantNoticeOff(tenant, seminar.locale)) return out;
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
      try {
        const r = await brevoSend(tenant, { email: to, name: consultant.name }, m, ["consultant_notice", `seminar:${seminar.slug}`]);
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
