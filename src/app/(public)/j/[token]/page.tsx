import { notFound, redirect } from "next/navigation";
import { CopyButton } from "@/components/CopyButton";
import { PublicShell } from "@/components/PublicShell";
import { SeminarHeader } from "@/components/SeminarHeader";
import { googleCalendarUrl, outlookCalendarUrl } from "@/lib/calendar";
import { bookingUrlFor, getConsultant, getTenant, logClick } from "@/lib/data";
import { fill, t } from "@/lib/i18n";
import { calendarEventFor, getRegistrationByToken } from "@/lib/personal";
import { decideLink, getPhase } from "@/lib/phase";
import { allowRequest } from "@/lib/ratelimit";

export default async function PersonalLinkPage({ params, searchParams }: PageProps<"/j/[token]">) {
  const { token } = await params;
  const { welcome } = await searchParams;
  if (!(await allowRequest("LINK_LIMITER"))) notFound();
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
  const shortUrl = ev.url.replace(/^https?:\/\//, "");
  return (
    <PublicShell locale={s.locale} wide>
      <div className="grid gap-10 lg:grid-cols-[1fr_1fr] lg:items-start">
        <div className="space-y-6">
          {welcome && (
            <div className="animate-fade-up flex items-start gap-4 rounded-2xl border border-sage/30 bg-sage/10 p-5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sage text-xl text-white">✓</span>
              <div>
                <p className="font-display text-2xl">{d.successTitle}</p>
                <p className="text-ink-soft">{d.successText}</p>
              </div>
            </div>
          )}
          <SeminarHeader seminar={s} showDescription={false} />
        </div>

        <section className="animate-fade-up relative" style={{ animationDelay: "0.2s" }}>
          {/* ticket */}
          <div className="overflow-hidden rounded-3xl bg-ink text-cream shadow-2xl">
            <div className="relative p-7">
              <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-gold/30 blur-2xl" />
              <p className="text-xs uppercase tracking-[0.25em] text-gold">{d.yourLink}</p>
              <p className="font-display mt-3 break-all text-3xl sm:text-4xl">
                {shortUrl.replace(r.token, "")}
                <span className="text-gold">{r.token}</span>
              </p>
              <p className="mt-3 text-sm text-cream/70">{fill(d.linkHint, { min: s.meetingOpensBeforeMin })}</p>
              <div className="mt-5">
                <CopyButton value={ev.url} label={d.copy} done={d.copied} className="inline-flex items-center gap-2 rounded-xl bg-cream px-4 py-2.5 font-semibold text-ink transition hover:bg-white" />
              </div>
            </div>
            <div className="relative border-t-2 border-dashed border-cream/20">
              <span className="absolute -left-4 -top-4 h-8 w-8 rounded-full bg-cream" />
              <span className="absolute -right-4 -top-4 h-8 w-8 rounded-full bg-cream" />
            </div>
            <div className="p-7">
              <p className="mb-3 text-xs uppercase tracking-[0.25em] text-cream/60">{d.addToCalendar}</p>
              <div className="grid grid-cols-3 gap-2">
                <a className="rounded-xl border border-cream/15 px-3 py-3 text-center text-sm font-medium transition hover:bg-white/10" href={googleCalendarUrl(ev)} target="_blank" rel="noopener noreferrer">Google</a>
                <a className="rounded-xl border border-cream/15 px-3 py-3 text-center text-sm font-medium transition hover:bg-white/10" href={outlookCalendarUrl(ev)} target="_blank" rel="noopener noreferrer">Outlook</a>
                <a className="rounded-xl border border-cream/15 px-3 py-3 text-center text-sm font-medium transition hover:bg-white/10" href={`/j/${r.token}/ics`}>Apple / iCal</a>
              </div>
            </div>
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
