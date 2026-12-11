import Link from "next/link";
import { getDb } from "@/db";
import { seminars } from "@/db/schema";
import { and, desc, eq, sql } from "drizzle-orm";
import { getTenant } from "@/lib/data";
import { kindsForSchedule, resolveTemplate } from "@/lib/email-templates";
import { effectiveSteps } from "@/lib/reminders";
import { ReminderScheduleForm } from "@/components/admin/ReminderScheduleForm";
import { formatInZone } from "@/lib/time";

/** All emails in one place: default templates per language, and which seminars have their own versions. */
export default async function EmailTemplatesPage() {
  const tenant = await getTenant();
  const withOwn = await getDb()
    .select({ id: seminars.id, title: seminars.title, startsAt: seminars.startsAt, timezone: seminars.timezone, templates: seminars.emailTemplates, ownSchedule: seminars.reminderSteps })
    .from(seminars)
    .where(and(eq(seminars.tenantId, tenant.id), sql`(${seminars.emailTemplates} <> '{}'::jsonb or ${seminars.reminderSteps} is not null)`))
    .orderBy(desc(seminars.startsAt))
    .limit(50);
  const steps = effectiveSteps(tenant.reminderSteps);
  const kinds = kindsForSchedule(steps);
  const badge = (kind: string, locale: string) => {
    const r = resolveTemplate(kind, locale, tenant.emailTemplates);
    if (r.off) return <span className="rounded bg-zinc-200 px-2 py-0.5 text-xs">Kapalı</span>;
    return r.source === "tenant" ? <span className="rounded bg-gold/25 px-2 py-0.5 text-xs font-semibold">Düzenlenmiş</span> : <span className="text-xs text-zinc-500">Yerleşik</span>;
  };
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold">E-posta şablonları</h1>
        <p className="text-sm text-ink-soft">
          Buradaki <b>varsayılan şablonlar</b> tüm seminerlerde kullanılır. Bir seminere özel metin için seminer sayfasında <b>E-postalar</b>&apos;a girin:
          seminere özel şablon, varsayılanın önüne geçer. Seminerin diline göre Türkçe veya Almanca şablon kullanılır.
          En alttaki <b>Alt bilgi</b>, her katılımcı e-postasının altına eklenen WhatsApp kanalı kutusu ve abonelikten çıkma linkleridir.
        </p>
      </div>
      <Link href="/admin/emails/sent" className="btn-secondary whitespace-nowrap">Gönderilen e-postalar</Link>
      </div>
      <section className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left">
            <tr>
              <th className="p-3">E-posta</th>
              <th className="p-3">Ne zaman</th>
              <th className="p-3">Türkçe</th>
              <th className="p-3">Almanca</th>
            </tr>
          </thead>
          <tbody>
            {kinds.map((k) => (
              <tr key={k.kind} className="border-t border-ink/5">
                <td className="p-3 font-semibold">{k.label}</td>
                <td className="p-3 text-zinc-600">{k.when}</td>
                {(["tr", "de"] as const).map((lang) => (
                  <td key={lang} className="p-3">
                    <div className="flex items-center gap-2">
                      <Link className="btn-secondary px-3 py-1 text-xs" href={`/admin/emails/edit?kind=${k.kind}&lang=${lang}`} aria-label={`${k.label} ${lang === "tr" ? "Türkçe" : "Almanca"} düzenle`}>
                        Düzenle
                      </Link>
                      {badge(k.kind, lang)}
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <ReminderScheduleForm scope="tenant" steps={steps} defaultSteps={steps} templateHrefBase="/admin/emails/edit?lang=tr&kind=" />
      <section className="card space-y-2">
        <h2 className="text-lg font-semibold">Seminere özel e-postası veya takvimi olan seminerler</h2>
        {withOwn.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz yok. Seminer sayfasında &quot;E-postalar&quot; ile ekleyebilirsiniz.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {withOwn.map((s) => (
              <li key={s.id}>
                <Link href={`/admin/seminars/${s.id}/emails`} className="underline">{s.title}</Link>{" "}
                <span className="text-zinc-500">
                  ({formatInZone(s.startsAt, s.timezone)}) · {Object.keys(s.templates).length} özel e-posta{s.ownSchedule ? " · kendi hatırlatma takvimi" : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      </div>
    </div>
  );
}
