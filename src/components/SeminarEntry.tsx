import { eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { tagBookingUrl } from "@/lib/calendly";
import { regCookieName } from "@/lib/cookies";
import { getDb } from "@/db";
import { registrations } from "@/db/schema";
import {
  afterRedirectFor,
  afterUrlFor,
  bookingUrlFor,
  getSeminarBookingOverride,
  getConsultant,
  getConsultantByCode,
  getNextSeminar,
  getPublicSeminar,
  getTenant,
  logClick,
} from "@/lib/data";
import { afterRedirectUrl } from "@/lib/after-redirect";
import { isPreviewBot } from "@/lib/bots";
import { detectChannel } from "@/lib/channel";
import { getEnv } from "@/lib/env";
import { t } from "@/lib/i18n";
import { decideLink, getPhase, phaseBoundaries } from "@/lib/phase";
import { seminarVersion } from "@/lib/seminarVersion";
import { LiveSeminarWatch } from "./LiveSeminarWatch";
import { RegistrationForm } from "./RegistrationForm";
import { SeminarHeader } from "./SeminarHeader";
import { StickyRegisterCta } from "./StickyRegisterCta";

/**
 * Handles the default link /s/{slug}, referral links /s/{slug}/{code} and registrants' invite links /d/{invite}
 * (rendered with the inherited consultant's code, so they behave exactly like that consultant's link).
 */
export async function SeminarEntry({ slug, code, auto = false, tag, fresh = false, invite }: { slug: string; code?: string; auto?: boolean; tag?: string; fresh?: boolean; invite?: string }) {
  const tenant = await getTenant();
  const seminar = await getPublicSeminar(tenant.id, slug);
  if (!seminar) notFound();

  const refConsultant = code ? await getConsultantByCode(tenant.id, code) : null;
  if (code && !refConsultant) redirect(`/s/${seminar.slug}`);
  const linkType = refConsultant ? "consultant" : "default";

  const token = (await cookies()).get(regCookieName(seminar.id))?.value;
  const reg = token
    ? ((await getDb().select().from(registrations).where(eq(registrations.token, token)).limit(1))[0] ?? null)
    : null;
  // fresh (?new=1): "register someone else" from a personal page, so this device's earlier
  // registration must not send the visitor back to that person's page.
  const registered = !fresh && !!reg && reg.seminarId === seminar.id;

  const now = new Date();
  const phase = getPhase(seminar, now);
  // Link-preview crawlers (WhatsApp etc.) always get this page with its share tags: a redirect would
  // show Zoom's or WhatsApp's preview instead, and their visits must not count as clicks.
  const h = await headers();
  const bot = isPreviewBot(h.get("user-agent"));
  const decision = bot ? ({ action: "form" } as const) : decideLink(linkType, phase, { registered });
  // Where the visitor came from (WhatsApp, Instagram …): only the derived label is kept.
  const channel = detectChannel({ tag, userAgent: h.get("user-agent"), referer: h.get("referer"), ownHost: h.get("host") });
  const base = { tenantId: tenant.id, seminarId: seminar.id, consultantId: refConsultant?.id ?? null, registrationId: reg?.id ?? null, linkType, phase, channel } as const;

  // A registered visitor coming back before the seminar sees their personal page.
  if (decision.action === "form" && registered) {
    await logClick({ ...base, action: "info" });
    redirect(`/j/${reg!.token}`);
  }

  if (decision.action === "meeting" && seminar.meetingUrl) {
    await logClick({ ...base, action: "meeting" });
    redirect(seminar.meetingUrl);
  }

  if (decision.action === "after") {
    // Stage 4: the office's WhatsApp (or another link), with a message naming the seminar and consultant.
    const stage4 = afterRedirectFor(tenant, seminar);
    if (stage4) {
      const owner = registered ? await getConsultant(reg!.consultantId) : refConsultant;
      const url = afterRedirectUrl(stage4, {
        locale: seminar.locale,
        title: seminar.title,
        consultantName: owner && !owner.deletedAt ? owner.name : null,
        firstName: registered ? reg!.firstName : null,
        lastName: registered ? reg!.lastName : null,
        code: registered ? reg!.token : null,
      });
      if (url) {
        await logClick({ ...base, consultantId: owner?.id ?? null, action: "after_redirect" });
        redirect(url);
      }
    }
    const channelUrl = afterUrlFor(tenant, seminar);
    if (channelUrl) {
      await logClick({ ...base, action: "channel" });
      redirect(channelUrl);
    }
    const next = await getNextSeminar(tenant.id, now, seminar.id);
    if (next) {
      await logClick({ ...base, action: "next_seminar" });
      redirect(`/s/${next.slug}${refConsultant ? `/${refConsultant.code}` : ""}`);
    }
  }

  if (decision.action === "booking" || decision.action === "after") {
    const owner = registered ? await getConsultant(reg!.consultantId) : refConsultant;
    const url = bookingUrlFor(tenant, seminar, owner, await getSeminarBookingOverride(seminar.id, owner?.id));
    if (url) {
      await logClick({ ...base, consultantId: owner?.id ?? null, action: "booking" });
      redirect(tagBookingUrl(url, registered ? reg!.id : null));
    }
  }

  // form, quick_form, or fallbacks when a URL is missing
  const quick = decision.action === "quick_form" || (decision.action === "meeting" && !seminar.meetingUrl);
  // auto: the open page reloading itself after an admin edit, not a new visit.
  if (!bot && !auto) await logClick({ ...base, action: quick ? "quick_form" : "form" });
  const d = t(seminar.locale);
  const { endAt } = phaseBoundaries(seminar);
  const closed = now > endAt;

  const benefits =
    seminar.locale === "de"
      ? ["Live-Fragen an Experten", "Persönlicher Teilnahmelink + Kalendereintrag", "Kostenloses Beratungsgespräch danach"]
      : ["Uzmanlara canlı soru sorma", "Kişisel katılım linki ve takvim daveti", "Sonrasında ücretsiz danışmanlık görüşmesi"];

  return (
    <main lang={seminar.locale} className="relative overflow-hidden">
      <div className="pointer-events-none absolute -right-40 -top-40 h-[480px] w-[480px] rounded-full bg-gold/20 blur-3xl animate-drift" />
      <div className="relative mx-auto grid max-w-6xl gap-10 px-5 py-10 sm:py-14 lg:grid-cols-[1.15fr_1fr] lg:gap-14">
        <div className="space-y-8">
          {!bot && (
            <LiveSeminarWatch
              query={`s=${seminar.slug}`}
              version={seminarVersion(seminar)}
              reloadTo={invite ? `/d/${invite}?auto=1` : `/s/${seminar.slug}${refConsultant ? `/${refConsultant.code}` : ""}?auto=1`}
            />
          )}
          <SeminarHeader seminar={seminar} consultantName={refConsultant?.name} />
          <ul className="space-y-3">
            {benefits.map((b, i) => (
              <li key={b} className="animate-fade-up flex items-center gap-3 text-ink" style={{ animationDelay: `${0.3 + i * 0.08}s` }}>
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-sage/15 text-sage">✓</span>
                {b}
              </li>
            ))}
          </ul>
        </div>
        <div id="kayit" className="scroll-mt-4 lg:sticky lg:top-24 lg:self-start">
          <div className="animate-fade-up" style={{ animationDelay: "0.2s" }}>
            {closed ? (
              <div className="card text-center text-ink-soft">{d.noSeminar}</div>
            ) : (
              <RegistrationForm
                seminarSlug={seminar.slug}
                refCode={refConsultant?.code}
                inviteCode={invite}
                channel={channel}
                quick={quick}
                askPhone={seminar.askPhone}
                phoneRequired={seminar.phoneRequired}
                fields={seminar.formFields}
                d={d}
                turnstileSiteKey={getEnv().TURNSTILE_SITE_KEY}
                lang={seminar.locale}
              />
            )}
          </div>
        </div>
      </div>
      {!closed && <StickyRegisterCta targetId="kayit" label={d.register} />}
    </main>
  );
}
