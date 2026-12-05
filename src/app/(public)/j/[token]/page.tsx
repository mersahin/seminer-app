import { notFound, redirect } from "next/navigation";
import { CopyButton } from "@/components/CopyButton";
import { PublicShell } from "@/components/PublicShell";
import { SeminarHeader } from "@/components/SeminarHeader";
import { googleCalendarUrl, outlookCalendarUrl } from "@/lib/calendar";
import { bookingUrlFor, getConsultant, getTenant, logClick } from "@/lib/data";
import { fill, t } from "@/lib/i18n";
import { calendarEventFor, getRegistrationByToken } from "@/lib/personal";
import { decideLink, getPhase } from "@/lib/phase";

export default async function PersonalLinkPage({ params, searchParams }: PageProps<"/j/[token]">) {
  const { token } = await params;
  const { welcome } = await searchParams;
  const row = await getRegistrationByToken(token);
  if (!row) notFound();
  const { registration: r, seminar: s } = row;
  const tenant = await getTenant();
  const phase = getPhase(s);
  const decision = decideLink("personal", phase, { registered: true });
  const base = { tenantId: tenant.id, seminarId: s.id, consultantId: r.consultantId, registrationId: r.id, linkType: "personal", phase } as const;

  if (decision.action === "meeting" && s.meetingUrl) {
    await logClick({ ...base, action: "meeting" });
    redirect(s.meetingUrl);
  }
  if (decision.action === "booking") {
    const url = bookingUrlFor(tenant, s, await getConsultant(r.consultantId));
    if (url) {
      await logClick({ ...base, action: "booking" });
      redirect(url);
    }
  }
  if (!welcome) await logClick({ ...base, action: "info" });

  const d = t(s.locale);
  const ev = calendarEventFor(r, s);
  return (
    <PublicShell locale={s.locale}>
      {welcome && (
        <div className="mb-6 rounded-xl border border-green-200 bg-green-50 p-4 text-green-900">
          <p className="text-lg font-bold">✓ {d.successTitle}</p>
          <p>{d.successText}</p>
        </div>
      )}
      <SeminarHeader seminar={s} />
      <section className="card space-y-4">
        <div>
          <h2 className="mb-1 font-semibold">{d.yourLink}</h2>
          <div className="flex gap-2">
            <input readOnly value={ev.url} className="input font-mono text-sm" />
            <CopyButton value={ev.url} label={d.copy} done={d.copied} />
          </div>
          <p className="mt-2 text-sm text-zinc-600">{fill(d.linkHint, { min: s.meetingOpensBeforeMin })}</p>
        </div>
        <div>
          <h2 className="mb-2 font-semibold">{d.addToCalendar}</h2>
          <div className="flex flex-wrap gap-2">
            <a className="btn-secondary" href={googleCalendarUrl(ev)} target="_blank" rel="noopener noreferrer">Google</a>
            <a className="btn-secondary" href={outlookCalendarUrl(ev)} target="_blank" rel="noopener noreferrer">Outlook</a>
            <a className="btn-secondary" href={`/j/${r.token}/ics`}>{d.appleIcs}</a>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
