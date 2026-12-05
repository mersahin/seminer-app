import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { regCookieName } from "@/lib/cookies";
import { getDb } from "@/db";
import { registrations } from "@/db/schema";
import {
  bookingUrlFor,
  getConsultant,
  getConsultantByCode,
  getNextSeminar,
  getPublicSeminar,
  getTenant,
  logClick,
} from "@/lib/data";
import { t } from "@/lib/i18n";
import { decideLink, getPhase, phaseBoundaries } from "@/lib/phase";
import { PublicShell } from "./PublicShell";
import { RegistrationForm } from "./RegistrationForm";
import { SeminarHeader } from "./SeminarHeader";

/** Handles both the default link /s/{slug} and referral links /s/{slug}/{code}. */
export async function SeminarEntry({ slug, code }: { slug: string; code?: string }) {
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
  const registered = !!reg && reg.seminarId === seminar.id;

  const now = new Date();
  const phase = getPhase(seminar, now);
  const decision = decideLink(linkType, phase, { registered });
  const base = { tenantId: tenant.id, seminarId: seminar.id, consultantId: refConsultant?.id ?? null, registrationId: reg?.id ?? null, linkType, phase } as const;

  // A registered visitor coming back before the seminar sees their personal page.
  if (decision.action === "form" && registered) {
    await logClick({ ...base, action: "info" });
    redirect(`/j/${reg!.token}`);
  }

  if (decision.action === "meeting" && seminar.meetingUrl) {
    await logClick({ ...base, action: "meeting" });
    redirect(seminar.meetingUrl);
  }

  if (decision.action === "next_seminar") {
    const next = await getNextSeminar(tenant.id, now, seminar.id);
    if (next) {
      await logClick({ ...base, action: "next_seminar" });
      redirect(`/s/${next.slug}${refConsultant ? `/${refConsultant.code}` : ""}`);
    }
  }

  if (decision.action === "booking" || decision.action === "next_seminar") {
    const owner = registered ? await getConsultant(reg!.consultantId) : refConsultant;
    const url = bookingUrlFor(tenant, seminar, owner);
    if (url) {
      await logClick({ ...base, consultantId: owner?.id ?? null, action: "booking" });
      redirect(url);
    }
  }

  // form, quick_form, or fallbacks when a URL is missing
  const quick = decision.action === "quick_form" || (decision.action === "meeting" && !seminar.meetingUrl);
  await logClick({ ...base, action: quick ? "quick_form" : "form" });
  const d = t(seminar.locale);
  const { endAt } = phaseBoundaries(seminar);
  const closed = now > endAt;

  return (
    <PublicShell locale={seminar.locale}>
      <SeminarHeader seminar={seminar} />
      {closed ? (
        <div className="card text-center text-zinc-600">{d.noSeminar}</div>
      ) : (
        <RegistrationForm
          seminarSlug={seminar.slug}
          refCode={refConsultant?.code}
          quick={quick}
          askPhone={seminar.askPhone}
          phoneRequired={seminar.phoneRequired}
          fields={seminar.formFields}
          d={d}
        />
      )}
    </PublicShell>
  );
}
