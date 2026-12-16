"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { getConsultantByCode, getPublicSeminar, getTenant, logClick } from "@/lib/data";
import { sendRegistrationEmail } from "@/lib/email";
import { notifyConsultants } from "@/lib/consultant-notice";
import { t } from "@/lib/i18n";
import { getPhase } from "@/lib/phase";
import { createRegistration } from "@/lib/registration";
import { loadInvite } from "@/lib/invite";
import { isValidTimeZone } from "@/lib/time";
import { regCookieName } from "@/lib/cookies";
import { allowRequest } from "@/lib/ratelimit";
import { audit } from "@/lib/audit";
import { verifyTurnstile } from "@/lib/turnstile";
import { onNewRegistration } from "@/lib/preferences";
import { channelFromTag, detectChannel } from "@/lib/channel";

async function registrationChannel(tag: FormDataEntryValue | null): Promise<string> {
  const fromForm = channelFromTag(tag);
  if (fromForm) return fromForm;
  const h = await headers();
  return detectChannel({ userAgent: h.get("user-agent"), referer: null });
}

export type RegisterState = {
  status: "idle" | "error" | "duplicate";
  message?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
};


export async function registerAction(_prev: RegisterState, form: FormData): Promise<RegisterState> {
  const slug = String(form.get("_seminar") ?? "");
  const code = String(form.get("_ref") ?? "");
  const quick = form.get("_mode") === "quick";
  const values = Object.fromEntries([...form.entries()].filter(([k]) => !k.startsWith("_")).map(([k, v]) => [k, String(v)]));

  // Honeypot: bots fill hidden fields. Pretend success without storing anything.
  if (String(form.get("_website") ?? "") !== "") return { status: "idle" };

  const tenant = await getTenant();
  const seminar = await getPublicSeminar(tenant.id, slug);
  if (!seminar) return { status: "error", message: "Seminar not found" };
  const d = t(seminar.locale);
  if (!(await allowRequest("FORM_LIMITER"))) {
    await audit({ actor: { type: "public", tenantId: tenant.id }, action: "registration.rate_limited", level: "warn", entityType: "seminar", entityId: seminar.id });
    return { status: "error", message: d.errorGeneric, values };
  }
  if (!(await verifyTurnstile(form.get("cf-turnstile-response") as string | null))) {
    await audit({ actor: { type: "public", tenantId: tenant.id }, action: "registration.bot_blocked", level: "warn", entityType: "seminar", entityId: seminar.id });
    return { status: "error", message: d.botCheckFailed, values };
  }

  const fieldErrors: Record<string, string> = {};
  const req = (k: string) => {
    const v = String(form.get(k) ?? "").trim();
    if (!v) fieldErrors[k] = d.required;
    return v;
  };
  const firstName = req("firstName");
  const lastName = req("lastName");
  const email = req("email");
  if (email && !z.email().safeParse(email).success) fieldErrors.email = d.invalidEmail;
  let phone: string | null = null;
  if (seminar.askPhone && !quick) {
    phone = seminar.phoneRequired ? req("phone") : String(form.get("phone") ?? "").trim() || null;
  }
  if (form.get("consent") !== "on") fieldErrors.consent = d.consentRequired;

  const answers: Record<string, string | boolean> = {};
  if (!quick) {
    for (const f of seminar.formFields) {
      const key = `f_${f.key}`;
      if (f.type === "checkbox") {
        answers[f.key] = form.get(key) === "on";
        if (f.required && !answers[f.key]) fieldErrors[key] = d.required;
      } else {
        const v = String(form.get(key) ?? "").trim().slice(0, 2000);
        if (f.required && !v) fieldErrors[key] = d.required;
        if (f.type === "select" && v && f.options && !f.options.includes(v)) fieldErrors[key] = d.required;
        if (v) answers[f.key] = v;
      }
    }
  }
  if (Object.keys(fieldErrors).length) return { status: "error", fieldErrors, values };

  const db = getDb();
  // Invite link of another registrant (/d/{code}): the inviter's consultant wins over any link code,
  // so the whole circle stays with the consultant who brought the first person (pool inviter → pool).
  const inviteCode = String(form.get("_inv") ?? "");
  const invite = inviteCode ? await loadInvite(db, inviteCode) : null;
  const inviter = invite && invite.seminar.id === seminar.id ? invite : null;
  const consultant = inviter ? inviter.consultant : code ? await getConsultantByCode(tenant.id, code) : null;
  const tz = String(form.get("_tz") ?? "");
  const result = await createRegistration(db, {
    tenantId: tenant.id,
    seminarId: seminar.id,
    consultantId: consultant?.active && !consultant.deletedAt ? consultant.id : null,
    invitedByRegistrationId: inviter?.inviter.id ?? null,
    input: {
      firstName: firstName.slice(0, 100),
      lastName: lastName.slice(0, 100),
      email: email.slice(0, 200),
      phone: phone?.slice(0, 50),
      answers,
      timezone: isValidTimeZone(tz) ? tz : null,
      // "updates" = single optional opt-in covering e-mail news + WhatsApp reminders (WhatsApp only kept with a phone number).
      marketingConsent: form.get("updates") === "on" || form.get("marketing") === "on",
      whatsappConsent: form.get("updates") === "on" || form.get("whatsapp") === "on",
      // Same box: the firm's team may contact the registrant after sign-up (e-mail, phone, WhatsApp).
      contactConsent: form.get("updates") === "on",
      // Channel seen when the form page was opened (hidden field); else guessed from this request.
      channel: await registrationChannel(form.get("_ch")),
    },
  });

  const phase = getPhase(seminar);
  const reg = result.registration;
  await audit({
    actor: { type: "public", tenantId: tenant.id },
    action: result.status === "duplicate" ? "registration.duplicate" : "registration.create",
    entityType: "registration",
    entityId: reg.id,
    details: { seminarId: seminar.id, consultantId: reg.consultantId, source: reg.source, phase, quick, ...(inviter ? { invitedBy: inviter.inviter.id } : {}), ...(result.status === "duplicate" && result.reactivated ? { reactivated: true } : {}) },
  });

  if (result.status === "duplicate") {
    if (phase === "live" && seminar.meetingUrl) {
      await logClick({ tenantId: tenant.id, seminarId: seminar.id, consultantId: reg.consultantId, registrationId: reg.id, linkType: code ? "consultant" : "default", phase, action: "meeting" });
      redirect(seminar.meetingUrl);
    }
    const recent = reg.lastEmailSentAt && Date.now() - reg.lastEmailSentAt.getTime() < 5 * 60_000;
    if (!recent) await sendRegistrationEmail(db, { tenant, seminar, registration: reg, kind: "resend" });
    return { status: "duplicate", message: d.already };
  }

  await onNewRegistration(db, tenant.id, reg.emailNormalized, form.get("updates") === "on");
  await sendRegistrationEmail(db, { tenant, seminar, registration: reg, kind: "confirmation" });
  if (reg.consultantId) {
    await notifyConsultants(db, { tenant, seminarId: seminar.id, registrationIds: [reg.id], via: reg.source === "pool" ? "pool" : "link" });
  }

  (await cookies()).set(regCookieName(seminar.id), reg.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 60,
  });

  redirect(phase === "live" ? `/j/${reg.token}` : `/j/${reg.token}?welcome=1`);
}
