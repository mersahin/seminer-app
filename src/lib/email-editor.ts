import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { seminars } from "@/db/schema";
import type { Seminar, Tenant } from "./data";
import { consultantVars, sampleConsultantNotice } from "./consultant-notice";
import { filledFooter, layoutFor, participantVars, sampleRegistration, sampleSeminar } from "./email";
import { defaultTemplate, fillHtml, kindInfo, placeholdersFor, resolveTemplate, type TemplateKind, type TemplateVars } from "./email-templates";

/** Nearest non-draft seminar, used to fill the preview with real-looking data. */
export async function previewSeminar(tenantId: string, locale: string): Promise<Seminar> {
  const [s] = await getDb()
    .select()
    .from(seminars)
    .where(and(eq(seminars.tenantId, tenantId), sql`${seminars.status} not in ('draft', 'deleted')`))
    .orderBy(sql`abs(extract(epoch from ${seminars.startsAt} - now()))`)
    .limit(1);
  return s ? { ...s, locale } : sampleSeminar(locale);
}

/** Everything the HTML editor needs for one template at one level (default or one seminar). */
export async function emailEditorProps(args: { tenant: Tenant; kind: TemplateKind; locale: string; seminar?: Seminar | null }) {
  const { tenant, kind, locale, seminar } = args;
  const info = kindInfo(kind);
  const sem = seminar ?? (await previewSeminar(tenant.id, locale));
  const current = resolveTemplate(kind, locale, tenant.emailTemplates, seminar ? seminar.emailTemplates : {});
  const fallback = seminar ? resolveTemplate(kind, locale, tenant.emailTemplates, {}) : { ...defaultTemplate(kind, locale), off: false };
  const customized = seminar ? !!seminar.emailTemplates?.[kind] : current.source === "tenant";
  const isFooter = kind === "footer";
  const previewVars: TemplateVars =
    info.audience === "consultant"
      ? consultantVars({ tenant, seminar: sem, ...sampleConsultantNotice(locale), via: "pool" })
      : participantVars({ tenant, seminar: sem, registration: sampleRegistration(locale), consultantName: "Elif Örnek", kind: isFooter ? "reminder_24h" : kind });
  const semTemplates = seminar ? seminar.emailTemplates : {};
  let before: string, after: string;
  if (isFooter) {
    // Footer preview: under a sample reminder (it shows both unsubscribe links).
    const body = fillHtml(resolveTemplate("reminder_24h", locale, tenant.emailTemplates, semTemplates).html, previewVars);
    [before, after] = layoutFor(tenant, locale, body, "%%BODY%%").split("%%BODY%%");
  } else {
    const footerTpl = resolveTemplate("footer", locale, tenant.emailTemplates, semTemplates).html;
    // Placeholders in the body are filled live in the editor; the footer is filled here once.
    const footer = info.audience === "participant" ? filledFooter(footerTpl, previewVars, "") : undefined;
    [before, after] = layoutFor(tenant, locale, "%%BODY%%", footer).split("%%BODY%%");
  }
  return {
    scope: (seminar ? "seminar" : "tenant") as "seminar" | "tenant",
    seminarId: seminar?.id,
    kind,
    locale,
    optional: info.optional,
    noSubject: isFooter,
    initial: { subject: current.subject, html: current.html, off: current.off },
    fallback: { subject: fallback.subject, html: fallback.html, off: fallback.off },
    fallbackLabel: seminar ? "Varsayılan şablon" : "Yerleşik şablon",
    customized,
    placeholders: placeholdersFor(kind),
    previewVars,
    layout: { before, after },
  };
}
