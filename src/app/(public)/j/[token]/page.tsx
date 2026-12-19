import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { tagBookingUrl } from "@/lib/calendly";
import { detectChannel, firstParam } from "@/lib/channel";
import { isPreviewBot } from "@/lib/bots";
import { seminarMetadata } from "@/lib/seo";
import { CopyButton } from "@/components/CopyButton";
import { EntryCountdown } from "@/components/EntryCountdown";
import { PublicShell } from "@/components/PublicShell";
import { SeminarHeader } from "@/components/SeminarHeader";
import { googleCalendarUrl, outlookCalendarUrl } from "@/lib/calendar";
import { afterRedirectFor, afterUrlFor, bookingUrlFor, getConsultant, getSeminarBookingOverride, getTenant, logClick } from "@/lib/data";
import { afterRedirectUrl } from "@/lib/after-redirect";
import { fill, t } from "@/lib/i18n";
import { calendarEventFor, getRegistrationByToken } from "@/lib/personal";
import { ensureInviteCode, inviteLink } from "@/lib/invite";
import { getDb } from "@/db";
import { decideLink, getPhase, phaseBoundaries } from "@/lib/phase";
import { allowRequest } from "@/lib/ratelimit";
import { formatInZone } from "@/lib/time";
import { ClearFormDrafts } from "@/components/formDraft";
import { LiveSeminarWatch } from "@/components/LiveSeminarWatch";
import { seminarVersion } from "@/lib/seminarVersion";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const row = await getRegistrationByToken(token);
  if (!row) return {};
  // Personal link: share tags without any personal data, never indexed.
  return { ...seminarMetadata(row.seminar, { path: `/j/${token}` }), robots: { index: false, follow: false } };
}

export default async function PersonalLinkPage({ params, searchParams }: PageProps<"/j/[token]">) {
  const { token } = await params;
  const { welcome, auto } = await searchParams;
  if (!(await allowRequest("LINK_LIMITER"))) notFound();
  const row = await getRegistrationByToken(token);
  if (!row) notFound();
  const { registration: r, seminar: s } = row;
  const tenant = await getTenant();
  const now = new Date();
  const phase = getPhase(s, now);
  // Link-preview crawlers get the page (with share tags), never a redirect or a counted click.
  const h = await headers();
  const bot = isPreviewBot(h.get("user-agent"));
  const decision = bot ? ({ action: "info" } as const) : decideLink("personal", phase, { registered: true });
  const channel = detectChannel({ tag: firstParam((await searchParams).k), userAgent: h.get("user-agent"), referer: h.get("referer"), ownHost: h.get("host") });
  const base = { tenantId: tenant.id, seminarId: s.id, consultantId: r.consultantId, registrationId: r.id, linkType: "personal", phase, channel } as const;

  if (decision.action === "meeting" && s.meetingUrl) {
    await logClick({ ...base, action: "meeting" });
    redirect(s.meetingUrl);
  }
  if (decision.action === "after") {
    // Stage 4: the office's WhatsApp (or another link), with a message naming the seminar, consultant and code.
    const stage4 = afterRedirectFor(tenant, s);
    if (stage4) {
      const owner = await getConsultant(r.consultantId);
      const url = afterRedirectUrl(stage4, {
        locale: s.locale,
        title: s.title,
        consultantName: owner && !owner.deletedAt ? owner.name : null,
        firstName: r.firstName,
        lastName: r.lastName,
        code: r.token,
      });
      if (url) {
        await logClick({ ...base, action: "after_redirect" });
        redirect(url);
      }
    }
    const channelUrl = afterUrlFor(tenant, s);
    if (channelUrl) {
      await logClick({ ...base, action: "channel" });
      redirect(channelUrl);
    }
  }
  if (decision.action === "booking" || decision.action === "after") {
    const owner = await getConsultant(r.consultantId);
    const url = bookingUrlFor(tenant, s, owner, await getSeminarBookingOverride(s.id, owner?.id));
    if (url) {
      await logClick({ ...base, action: "booking" });
      redirect(tagBookingUrl(url, r.id));
    }
  }
  // auto=1: the countdown page re-checking on its own, not a visitor click.
  if (!welcome && !auto && !bot) await logClick({ ...base, action: "info" });

  const d = t(s.locale);
  const ev = calendarEventFor(r, s);
  const shortUrl = ev.url.replace(/^https?:\/\//, "");
  // Before the meeting opens (or live without a meeting URL yet): countdown + auto-redirect.
  const waiting = phase === "before" || (phase === "live" && !s.meetingUrl);
  const { openAt } = phaseBoundaries(s);
  // Who this page belongs to, and a way out for someone else on the same device (shared phone,
  // a consultant testing their own link): the registration form with the same consultant's link,
  // ignoring this device's registration cookie.
  const lastInitial = r.lastName.trim().charAt(0);
  const displayName = `${r.firstName.trim()}${lastInitial ? ` ${lastInitial.toLocaleUpperCase(s.locale)}.` : ""}`;
  const owner = phase === "before" || phase === "live" ? await getConsultant(r.consultantId) : null;
  // Own invite link (/d/{code}): friends register under the same consultant, with this person as inviter.
  const open = phase === "before" || phase === "live";
  const inviteCode = open && !bot ? await ensureInviteCode(getDb(), r) : null;
  const invite = inviteCode ? inviteLink(inviteCode) : null;
  const newRegHref = open ? (inviteCode ? `/d/${inviteCode}?new=1` : `/s/${s.slug}${owner ? `/${owner.code}` : ""}?new=1`) : null;
  return (
    <PublicShell locale={s.locale} wide>
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr_1fr] lg:items-start">
        <div className="space-y-6">
          <ClearFormDrafts prefix="reg:" kind="session" />
          {!bot && <LiveSeminarWatch query={`j=${r.token}`} version={seminarVersion(s)} reloadTo={`/j/${r.token}?auto=1`} />}
          {welcome && (
            <div className="animate-fade-up flex items-start gap-4 rounded-2xl border border-sage/30 bg-sage/10 p-5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sage text-xl text-white">✓</span>
              <div>
                <p className="font-display text-2xl">{d.successTitle}</p>
                <p className="text-ink-soft">{d.successText}</p>
              </div>
            </div>
          )}
          {!bot && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-ink/10 bg-white/60 p-4" data-testid="registered-as">
              <p className="flex items-center gap-2 font-semibold">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sage text-sm text-white">✓</span>
                {fill(d.registeredAs, { name: displayName })}
              </p>
              {newRegHref && (
                <>
                  <p className="basis-full text-sm text-ink-soft">{d.registeredAsHint}</p>
                  <a href={newRegHref} className="inline-flex items-center gap-1 rounded-xl border border-ink/15 px-3 py-2 text-sm font-medium transition hover:bg-ink/5">
                    {d.newRegistration} →
                  </a>
                </>
              )}
            </div>
          )}
          <SeminarHeader seminar={s} showDescription={false} showCountdown={!waiting} />
          {invite && (
            <div className="space-y-3 rounded-2xl border border-gold/40 bg-gold/10 p-5" data-testid="invite-box">
              <p className="font-display text-xl">{d.inviteTitle}</p>
              <p className="text-sm text-ink-soft">{d.inviteHint}</p>
              <p className="break-all font-mono text-sm" data-testid="invite-link">{invite.replace(/^https?:\/\//, "")}</p>
              <div className="flex flex-wrap gap-2">
                <CopyButton value={invite} label={d.copy} done={d.copied} className="inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-cream transition hover:bg-ink/90" />
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(fill(d.inviteMessage, { title: s.title, link: invite }))}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl border border-ink/15 px-4 py-2.5 text-sm font-medium transition hover:bg-ink/5"
                >
                  {d.inviteWhatsApp}
                </a>
              </div>
            </div>
          )}
        </div>

        <section className="animate-fade-up relative" style={{ animationDelay: "0.2s" }}>
          {/* ticket */}
          <div className="overflow-hidden rounded-3xl bg-ink text-cream shadow-2xl">
            {waiting && (
              <div className="relative border-b border-cream/10 p-5 sm:p-7">
                <EntryCountdown
                  token={r.token}
                  openAtIso={openAt.toISOString()}
                  startsLabel={`${formatInZone(s.startsAt, s.timezone, s.locale)} · ${d.whenGermany}`}
                  title={s.title}
                  serverNow={now.getTime()}
                  hasMeeting={!!s.meetingUrl}
                  live={phase === "live"}
                  locale={s.locale}
                  d={{ title: d.countdownTitle, hint: fill(d.countdownHint, { min: s.meetingOpensBeforeMin }), startsAt: d.countdownStartsAt, opening: d.countdownOpening, waiting: d.countdownWaiting, join: d.countdownJoin }}
                />
              </div>
            )}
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
