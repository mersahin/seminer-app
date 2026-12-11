import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { seminars } from "@/db/schema";
import { getTenant } from "@/lib/data";
import { ReminderScheduleForm } from "@/components/admin/ReminderScheduleForm";
import { kindsForSchedule, resolveTemplate } from "@/lib/email-templates";
import { effectiveSteps, reminderSchedule } from "@/lib/reminders";
import { formatInZone } from "@/lib/time";

/** All emails of one seminar: which use the default and which have a version just for this seminar. */
export default async function SeminarEmails({ params }: PageProps<"/admin/seminars/[id]/emails">) {
  const { id } = await params;
  const tenant = await getTenant();
  const [s] = await getDb().select().from(seminars).where(and(eq(seminars.id, id), eq(seminars.tenantId, tenant.id))).limit(1);
  if (!s) notFound();
  const defaultSteps = effectiveSteps(tenant.reminderSteps);
  const steps = effectiveSteps(tenant.reminderSteps, s.reminderSteps);
  const at = new Map(reminderSchedule(s.startsAt, steps).map((r) => [r.kind, r.at]));
  return (
    <div className="space-y-4">
      <Link href={`/admin/seminars/${s.id}`} className="text-sm text-ink-soft hover:underline">← {s.title}</Link>
      <div>
        <h1 className="text-2xl font-bold">E-postalar · {s.title}</h1>
        <p className="text-sm text-ink-soft">
          Bu seminerin katılımcılarına giden e-postalar ({s.locale === "de" ? "Almanca" : "Türkçe"}). &quot;Varsayılan&quot; olanlar{" "}
          <Link href="/admin/emails" className="underline">varsayılan şablonu</Link> kullanır; düzenlediğiniz an yalnızca bu seminere özel olur.
        </p>
      </div>
      <section className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left">
            <tr>
              <th className="p-3">E-posta</th>
              <th className="p-3">Ne zaman</th>
              <th className="p-3">Şablon</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {kindsForSchedule(steps).map((k) => {
              const r = resolveTemplate(k.kind, s.locale, tenant.emailTemplates, s.emailTemplates);
              return (
                <tr key={k.kind} className="border-t border-ink/5">
                  <td className="p-3 font-semibold">{k.label}</td>
                  <td className="p-3 text-zinc-600">
                    {k.when}
                    {at.get(k.kind) && <span className="block text-xs">{formatInZone(at.get(k.kind)!, s.timezone)}</span>}
                  </td>
                  <td className="p-3">
                    {r.off ? (
                      <span className="rounded bg-zinc-200 px-2 py-0.5 text-xs">Gönderilmiyor</span>
                    ) : s.emailTemplates?.[k.kind] ? (
                      <span className="rounded bg-gold/25 px-2 py-0.5 text-xs font-semibold">Seminere özel</span>
                    ) : (
                      <span className="text-xs text-zinc-500">Varsayılan</span>
                    )}
                  </td>
                  <td className="p-3 text-right">
                    <Link className="btn-secondary px-3 py-1 text-xs" href={`/admin/seminars/${s.id}/emails/edit?kind=${k.kind}`} aria-label={`${k.label} düzenle`}>
                      Düzenle
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <ReminderScheduleForm
        scope="seminar"
        seminarId={s.id}
        steps={steps}
        own={!!s.reminderSteps}
        defaultSteps={defaultSteps}
        templateHrefBase={`/admin/seminars/${s.id}/emails/edit?kind=`}
      />
    </div>
  );
}
