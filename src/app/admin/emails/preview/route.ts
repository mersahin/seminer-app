import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { seminars } from "@/db/schema";
import { getAdmin } from "@/lib/auth";
import { getTenant } from "@/lib/data";
import { renderConsultantNotice, sampleConsultantNotice } from "@/lib/consultant-notice";
import { renderEmail, sampleRegistration, TEMPLATE_KINDS, type TemplateKind } from "@/lib/email";

/** The saved email exactly as recipients get it, filled with an example person and the nearest seminar. */
export async function GET(req: Request) {
  if (!(await getAdmin())) return new Response("unauthorized", { status: 401 });
  const q = new URL(req.url).searchParams;
  const kind = (TEMPLATE_KINDS.find((k) => k.kind === q.get("kind"))?.kind ?? "confirmation") as TemplateKind;
  const locale = q.get("lang") === "de" ? "de" : "tr";
  const tenant = await getTenant();
  const [sem] = await getDb()
    .select()
    .from(seminars)
    .where(and(eq(seminars.tenantId, tenant.id), sql`${seminars.status} <> 'draft'`))
    .orderBy(sql`abs(extract(epoch from ${seminars.startsAt} - now()))`)
    .limit(1);
  const seminar = sem
    ? { ...sem, locale }
    : ({ id: "x", slug: "ornek", title: "Almanya'da Ev Sahibi Olmak", description: "", locale, timezone: "Europe/Berlin", startsAt: new Date(Date.now() + 7 * 86400_000), durationMinutes: 90, meetingOpensBeforeMin: 15, whatsappChannelUrl: null } as unknown as typeof seminars.$inferSelect);
  const m =
    kind === "consultant_notice"
      ? renderConsultantNotice({ tenant, seminar, ...sampleConsultantNotice(locale), via: "pool" })
      : renderEmail({ tenant, seminar, registration: sampleRegistration(locale), kind });
  const bar = `<div style="font:14px Arial;background:#18181b;color:#fff;padding:10px 16px">Konu: <b>${m.subject.replace(/</g, "&lt;")}</b></div>`;
  return new Response(m.html.replace(/(<body[^>]*>)/, `$1${bar}`), {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "x-robots-tag": "noindex" },
  });
}
