import { and, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { SeminarForm } from "@/components/admin/SeminarForm";
import { getDb } from "@/db";
import { seminars } from "@/db/schema";
import { getTenant } from "@/lib/data";
import { utcToZonedLocal } from "@/lib/time";

export default async function EditSeminar({ params }: PageProps<"/admin/seminars/[id]/edit">) {
  const { id } = await params;
  const tenant = await getTenant();
  const [s] = await getDb().select().from(seminars).where(and(eq(seminars.id, id), eq(seminars.tenantId, tenant.id))).limit(1);
  if (!s) notFound();
  if (s.status === "deleted") redirect(`/admin/seminars/${s.id}`);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Semineri düzenle</h1>
      <SeminarForm
        initial={{
          id: s.id,
          title: s.title,
          slug: s.slug,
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
          status: s.status,
        }}
      />
    </div>
  );
}
