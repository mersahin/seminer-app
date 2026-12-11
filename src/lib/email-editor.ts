import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { seminars } from "@/db/schema";
import type { Seminar, Tenant } from "./data";
import { consultantVars, sampleConsultantNotice } from "./consultant-notice";
import { layoutFor, participantVars, sampleRegistration, sampleSeminar } from "./email";
import { defaultTemplate, placeholdersFor, resolveTemplate, TEMPLATE_KINDS, type TemplateKind, type TemplateVars } from "./email-templates";

/** Nearest non-draft seminar, used to fill the preview with real-looking data. */
export async function previewSeminar(tenantId: string, locale: string): Promise<Seminar> {
  const [s] = await getDb()
    .select()
    .from(seminars)
    .where(and(eq(seminars.tenantId, tenantId), sql`${seminars.status} <> 'draft'`))
    .orderBy(sql`abs(extract(epoch from ${seminars.startsAt} - now()))`)
    .limit(1);
  return s ? { ...s, locale } : sampleSeminar(locale);
}

/** Everything the HTML editor needs for one template at one level (default or one seminar). */
export async function emailEditorProps(args: { tenant: Tenant; kind: TemplateKind; locale: string; seminar?: Seminar | null }) {
  const { tenant, kind, locale, seminar } = args;
  const info = TEMPLATE_KINDS.find((k) => k.kind === kind)!;
  const sem = seminar ?? (await previewSeminar(tenant.id, locale));
  const current = resolveTemplate(kind, locale, tenant.emailTemplates, seminar ? seminar.emailTemplates : {});
  const fallback = seminar ? resolveTemplate(kind, locale, tenant.emailTemplates, {}) : { ...defaultTemplate(kind, locale), off: false };
  const customized = seminar ? !!seminar.emailTemplates?.[kind] : current.source === "tenant";
  const previewVars: TemplateVars =
    info.audience === "consultant"
      ? consultantVars({ tenant, seminar: sem, ...sampleConsultantNotice(locale), via: "pool" })
      : participantVars({ tenant, seminar: sem, registration: sampleRegistration(locale), consultantName: "Elif Örnek" });
  const [before, after] = layoutFor(tenant, locale, "%%BODY%%").split("%%BODY%%");
  return {
    scope: (seminar ? "seminar" : "tenant") as "seminar" | "tenant",
    seminarId: seminar?.id,
    kind,
    locale,
    optional: info.optional,
    initial: { subject: current.subject, html: current.html, off: current.off },
    fallback: { subject: fallback.subject, html: fallback.html, off: fallback.off },
    fallbackLabel: seminar ? "Varsayılan şablon" : "Yerleşik şablon",
    customized,
    placeholders: placeholdersFor(kind),
    previewVars,
    layout: { before, after },
  };
}
