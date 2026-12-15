import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { SeminarForm, type SeminarFormValues } from "@/components/admin/SeminarForm";
import { getDb } from "@/db";
import { seminars } from "@/db/schema";
import { getTenant } from "@/lib/data";
import { utcToZonedLocal } from "@/lib/time";

const blank: SeminarFormValues = {
  title: "",
  slug: "",
  description: "",
  locale: "tr",
  timezone: "Europe/Berlin",
  startsAtLocal: "",
  durationMinutes: 90,
  meetingUrl: "",
  meetingOpensBeforeMin: 15,
  bookingSwitchAfterMin: 45,
  defaultBookingUrl: "",
  distributionMode: "auto",
  poolFallbackUrl: "",
  whatsappChannelUrl: "",
  afterRedirect: "",
  bookingKeepHours: 30,
  waitingEmailAfterMin: 10,
  missedEmailEnabled: true,
  missedEmailNextDayAt: "",
  ogImageUrl: "",
  listed: false,
  askPhone: true,
  phoneRequired: false,
  formFields: [],
  status: "draft",
};

/** /admin/seminars/new?from=<id>: an existing seminar as a template (everything copied, new slug, draft). */
export default async function NewSeminar({ searchParams }: PageProps<"/admin/seminars/new">) {
  const fromRaw = (await searchParams).from;
  const from = typeof fromRaw === "string" && /^[0-9a-f-]{36}$/i.test(fromRaw) ? fromRaw : null;
  let initial = blank;
  let source: { id: string; title: string; emailCount: number } | null = null;
  if (from) {
    const tenant = await getTenant();
    const [s] = await getDb().select().from(seminars).where(and(eq(seminars.id, from), eq(seminars.tenantId, tenant.id))).limit(1);
    if (s) {
      source = { id: s.id, title: s.title, emailCount: Object.keys(s.emailTemplates ?? {}).length };
      initial = {
        title: s.title,
        slug: "",
        description: s.description,
        locale: s.locale,
        timezone: s.timezone,
        startsAtLocal: utcToZonedLocal(s.startsAt, s.timezone),
        durationMinutes: s.durationMinutes,
        meetingUrl: s.meetingUrl,
        meetingOpensBeforeMin: s.meetingOpensBeforeMin,
        bookingSwitchAfterMin: s.bookingSwitchAfterMin,
        defaultBookingUrl: s.defaultBookingUrl ?? "",
        distributionMode: s.distributionMode,
        poolFallbackUrl: s.poolFallbackUrl ?? "",
        whatsappChannelUrl: s.whatsappChannelUrl ?? "",
        afterRedirect: s.afterRedirect ?? "",
          bookingKeepHours: s.bookingKeepMinutes / 60,
        waitingEmailAfterMin: s.waitingEmailAfterMin,
        missedEmailEnabled: s.missedEmailEnabled,
        missedEmailNextDayAt: s.missedEmailNextDayAt ?? "",
        ogImageUrl: s.ogImageUrl ?? "",
        listed: s.listed,
        askPhone: s.askPhone,
        phoneRequired: s.phoneRequired,
        formFields: s.formFields,
        status: "draft",
      };
    }
  }
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Yeni seminer</h1>
      {source && (
        <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          <Link href={`/admin/seminars/${source.id}`} className="underline">{source.title}</Link> seminerinin tüm bilgileri kopyalandı.
          Başlığı ve tarihi kontrol edip kaydedin. Slug boş bırakılırsa otomatik oluşturulur, seminer taslak olarak kaydedilir.
        </p>
      )}
      <SeminarForm initial={initial} draftKey={source ? `seminar:new-from-${source.id}` : "seminar:new"} copyFrom={source ? { id: source.id, emailCount: source.emailCount } : undefined} />
    </div>
  );
}
