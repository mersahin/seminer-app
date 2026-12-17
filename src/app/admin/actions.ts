"use server";

import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { adminUsers, consultants, registrations, seminarConsultants, seminars, tenants, type EmailTemplate, type FormField } from "@/db/schema";
import { clearPending2fa, createPending2fa, createSession, destroySession, hashPassword, readPending2fa, requireAdmin, requireSuperadmin, verifyPassword } from "@/lib/auth";
import { checkSecondFactor, recoveryHashes, TWO_FACTOR_OFF } from "@/lib/two-factor";
import { generateRecoveryCodes, generateSecret, otpauthUri, qrSvg, verifyTotp } from "@/lib/totp";
import { adminActor, audit } from "@/lib/audit";
import { getTenant } from "@/lib/data";
import { maskEmail } from "@/lib/privacy";
import { sampleSeminar, sendRegistrationEmail, sendTestEmail } from "@/lib/email";
import { isProvider } from "@/lib/mail-transport";
import { defaultTemplate, isTemplateKind, kindInfo, resolveTemplate, sanitizeTemplateHtml, tenantTemplateKey } from "@/lib/email-templates";
import { syncSeminarConsultants } from "@/lib/registration";
import { updateRegistrant, type RegistrantPatch } from "@/lib/registrant-edit";
import { parseAddressList } from "@/lib/inbox";
import { BUILTIN_STEPS, normalizeSteps } from "@/lib/reminders";
import { deleteConsultant, restoreConsultant } from "@/lib/consultants";
import { deleteSeminar, PERMANENT_CONFIRM_WORD, restoreSeminar } from "@/lib/seminar-delete";
import { notifyConsultants, sendConsultantNoticeTest } from "@/lib/consultant-notice";
import { isValidTimeZone, zonedLocalToUtc } from "@/lib/time";
import { slugify } from "@/lib/tokens";
import { adminErrorMessage, dbErrorDetails, isConstraintError } from "@/lib/db-errors";
import { log } from "@/lib/log";
import { saveSmtp2goLimits, smtp2goShare, smtp2goUsage } from "@/lib/smtp2go-quota";
import { clearAlerts } from "@/lib/ops";
import { parseAfterRedirect } from "@/lib/after-redirect";

export type FormState = { error?: string; ok?: string; email?: string; /** Login: password OK, 2FA code needed. */ need2fa?: boolean };

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
/** "30" / "1,5" hours -> minutes; empty or invalid = 30 h, clamped to 0..720 h. */
const keepMinutes = (raw: string) => {
  const h = raw === "" ? 30 : Number(raw.replace(",", "."));
  return Math.round(Math.min(720, Math.max(0, Number.isFinite(h) ? h : 30)) * 60);
};
/** Stage-4 redirect: WhatsApp number or http(s) link; throws a readable error otherwise. */
const afterRedirectValue = (f: FormData, k: string) => {
  const r = parseAfterRedirect(str(f, k));
  if ("error" in r) throw new Error(r.error);
  return r.value;
};
const optUrl = (f: FormData, k: string) => {
  const v = str(f, k);
  if (!v) return null;
  if (!z.url({ protocol: /^https?$/ }).safeParse(v).success) throw new Error(`Geçersiz URL: ${v}`);
  return v;
};
/** "HH:MM" (24 h) or null for empty/invalid input. */
function parseHourMinute(v: FormDataEntryValue | null): string | null {
  const m = typeof v === "string" ? v.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/) : null;
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : null;
}

const int = (f: FormData, k: string, def: number) => {
  const n = parseInt(str(f, k), 10);
  return Number.isFinite(n) ? n : def;
};

// ---------- auth ----------

export async function loginAction(_: FormState, form: FormData): Promise<FormState> {
  if (form.get("step") === "2fa") return loginSecondFactor(form);
  const email = str(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  const [user] = await getDb().select().from(adminUsers).where(eq(adminUsers.email, email)).limit(1);
  // Constant-ish work even when the user does not exist.
  const ok = user ? await verifyPassword(password, user.passwordHash) : (await verifyPassword(password, "pbkdf2$1000$AAAA$AAAA"), false);
  if (!user || !ok || !user.active) {
    await audit({
      actor: user ? adminActor(user) : { type: "public", tenantId: null },
      action: "auth.login_failed",
      level: "warn",
      details: { email: maskEmail(email), reason: !user ? "unknown_user" : !ok ? "bad_password" : "inactive" },
    });
    return { error: "E-posta veya şifre hatalı", email };
  }
  if (user.totpEnabledAt) {
    await createPending2fa(user.id);
    return { need2fa: true, email };
  }
  await getDb().update(adminUsers).set({ lastLoginAt: new Date() }).where(eq(adminUsers.id, user.id));
  await createSession(user.id);
  await audit({ actor: adminActor(user), action: "auth.login", entityType: "admin_user", entityId: user.id });
  redirect("/admin");
}

/** Second login step: 6-digit code from the authenticator app, or a recovery code. */
async function loginSecondFactor(form: FormData): Promise<FormState> {
  const id = await readPending2fa();
  const email = str(form, "email");
  if (!id) return { error: "Süre doldu. Lütfen e-posta ve şifreyle tekrar giriş yapın.", email };
  const [user] = await getDb().select().from(adminUsers).where(eq(adminUsers.id, id)).limit(1);
  if (!user || !user.active) {
    await clearPending2fa();
    return { error: "E-posta veya şifre hatalı", email };
  }
  const r = await checkSecondFactor(getDb(), user, str(form, "code"));
  if (!r.ok) {
    if (r.reason === "not_enabled") {
      // 2FA was reset meanwhile: the password was already checked, so let them in.
    } else {
      await audit({ actor: adminActor(user), action: "auth.2fa_failed", level: "warn", entityType: "admin_user", entityId: user.id, details: { reason: r.reason } });
      const error =
        r.reason === "locked"
          ? `Çok fazla hatalı kod. ${new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(r.lockedUntil!)} sonrasında tekrar deneyin.`
          : "Kod hatalı. Uygulamadaki güncel 6 haneli kodu veya bir kurtarma kodunu girin.";
      return { need2fa: true, email: user.email, error };
    }
  }
  await clearPending2fa();
  await getDb().update(adminUsers).set({ lastLoginAt: new Date() }).where(eq(adminUsers.id, user.id));
  await createSession(user.id);
  await audit({
    actor: adminActor(user),
    action: "auth.login",
    entityType: "admin_user",
    entityId: user.id,
    details: { twoFactor: r.ok ? r.method : "reset", ...(r.ok && r.method === "recovery" ? { recoveryLeft: r.recoveryLeft } : {}) },
  });
  redirect(r.ok && r.method === "recovery" && r.recoveryLeft <= 3 ? "/admin/settings?rc=low#iki-adim" : "/admin");
}

export async function logoutAction() {
  const { getAdmin } = await import("@/lib/auth");
  const me = await getAdmin();
  if (me) await audit({ actor: adminActor(me), action: "auth.logout", entityType: "admin_user", entityId: me.id });
  await destroySession();
  redirect("/admin/login");
}

// ---------- seminars ----------

function parseFormFields(raw: string): FormField[] {
  if (!raw) return [];
  const data = JSON.parse(raw) as FormField[];
  const used = new Set<string>();
  return data
    .filter((f) => f.label?.trim())
    .map((f) => {
      let key = slugify(f.key || f.label).replace(/-/g, "_") || "field";
      while (used.has(key)) key += "_";
      used.add(key);
      const type = (["text", "textarea", "tel", "number", "select", "checkbox"] as const).includes(f.type) ? f.type : "text";
      return {
        key,
        label: f.label.trim(),
        type,
        required: !!f.required,
        options: type === "select" ? (f.options ?? []).map((o) => o.trim()).filter(Boolean) : undefined,
      };
    });
}

/** Is this slug free in the tenant (ignoring the seminar being edited)? Plus the next free "-N" variant. One query. */
async function slugAvailability(db: ReturnType<typeof getDb>, tenantId: string, slug: string, excludeId?: string) {
  const rows = await db
    .select({ id: seminars.id, title: seminars.title, status: seminars.status, slug: seminars.slug })
    .from(seminars)
    .where(and(eq(seminars.tenantId, tenantId), sql`(${seminars.slug} = ${slug} or ${seminars.slug} like ${slug.replace(/[%_\\]/g, "\\$&") + "-%"})`));
  const used = new Set(rows.filter((r) => r.id !== excludeId).map((r) => r.slug));
  const clash = rows.find((r) => r.slug === slug && r.id !== excludeId);
  let free = "";
  for (let i = 2; i < 1000 && !free; i++) if (!used.has(`${slug}-${i}`)) free = `${slug}-${i}`;
  return { clash: clash ? { title: clash.title, status: clash.status } : undefined, free };
}

export type SlugCheck = { slug: string; auto: boolean; ok: boolean; takenBy?: string; archived?: boolean; deleted?: boolean; willUse?: string; suggestion?: string };

/** Live check for the seminar form: which link will this seminar get? */
export async function checkSlugAction(input: { slug: string; title: string; id?: string }): Promise<SlugCheck> {
  await requireAdmin();
  const tenant = await getTenant();
  const typed = slugify(input.slug ?? "");
  const slug = typed || slugify(input.title ?? "");
  if (!slug) return { slug: "", auto: !typed, ok: false };
  const { clash, free } = await slugAvailability(getDb(), tenant.id, slug, input.id || undefined);
  if (!clash) return { slug, auto: !typed, ok: true, willUse: slug };
  return {
    slug,
    auto: !typed,
    ok: !typed,
    takenBy: clash.title,
    archived: clash.status === "archived",
    deleted: clash.status === "deleted",
    willUse: typed ? undefined : free,
    suggestion: free,
  };
}

export async function saveSeminarAction(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const tenant = await getTenant();
  const db = getDb();
  const id = str(form, "id");
  let savedId = id;
  try {
    const timezone = str(form, "timezone") || "Europe/Berlin";
    if (!isValidTimeZone(timezone)) return { error: "Geçersiz saat dilimi" };
    const title = str(form, "title");
    if (!title) return { error: "Başlık zorunlu" };
    const startsLocal = str(form, "startsAt");
    if (!startsLocal) return { error: "Başlangıç zamanı zorunlu" };
    const typedSlug = slugify(str(form, "slug"));
    let slug = typedSlug || slugify(title);
    if (!slug) return { error: "Başlıktan bir bağlantı adresi (slug) üretilemedi; lütfen Slug alanını doldurun." };
    // Check the slug up front instead of relying on the DB constraint: clearer message, and an
    // auto-generated slug (field left empty) simply gets the next free suffix.
    const { clash, free } = await slugAvailability(db, tenant.id, slug, id);
    if (clash) {
      if (!typedSlug && free) slug = free;
      else
        return {
          error: `“${slug}” bağlantı adresi zaten “${clash.title}” seminerinde kullanılıyor${clash.status === "archived" ? " (arşivde)" : clash.status === "deleted" ? " (Silinenlerde; kalıcı silerseniz adres boşalır)" : ""}. Slug alanına farklı bir adres yazın${free ? `, örneğin ${free}` : ""}. Girdiğiniz bilgiler korunuyor.`,
        };
    }
    const values = {
      title,
      slug,
      description: str(form, "description"),
      locale: str(form, "locale") === "de" ? "de" : "tr",
      timezone,
      startsAt: zonedLocalToUtc(startsLocal, timezone),
      durationMinutes: int(form, "durationMinutes", 90),
      meetingUrl: optUrl(form, "meetingUrl") ?? "",
      meetingOpensBeforeMin: int(form, "meetingOpensBeforeMin", 15),
      bookingSwitchAfterMin: int(form, "bookingSwitchAfterMin", 45),
      defaultBookingUrl: optUrl(form, "defaultBookingUrl"),
      distributionMode: (str(form, "distributionMode") === "manual" ? "manual" : "auto") as "auto" | "manual",
      poolFallbackUrl: optUrl(form, "poolFallbackUrl"),
      whatsappChannelUrl: optUrl(form, "whatsappChannelUrl"),
      afterRedirect: afterRedirectValue(form, "afterRedirect"),
      bookingKeepMinutes: keepMinutes(str(form, "bookingKeepHours")),
      waitingEmailAfterMin: form.get("waitingEmailOn") === "on" ? Math.min(120, Math.max(0, int(form, "waitingEmailAfterMin", 10))) : null,
      missedEmailEnabled: form.get("missedEmailEnabled") === "on",
      missedEmailNextDayAt: parseHourMinute(form.get("missedEmailNextDayAt")),
      ogImageUrl: optUrl(form, "ogImageUrl"),
      listed: form.get("listed") === "on",
      askPhone: form.get("askPhone") === "on" || form.get("phoneRequired") === "on",
      phoneRequired: form.get("phoneRequired") === "on",
      formFields: parseFormFields(str(form, "formFields")),
      status: (["draft", "published", "archived"].includes(str(form, "status")) ? str(form, "status") : "draft") as
        | "draft"
        | "published"
        | "archived",
    };
    if (id) {
      await db.update(seminars).set(values).where(and(eq(seminars.id, id), eq(seminars.tenantId, tenant.id)));
    } else {
      // Copied from another seminar ("Kopyala (şablon)"): its own email templates come along.
      const fromId = str(form, "copyEmailsFrom");
      const copied = /^[0-9a-f-]{36}$/i.test(fromId)
        ? (await db.select({ t: seminars.emailTemplates }).from(seminars).where(and(eq(seminars.id, fromId), eq(seminars.tenantId, tenant.id))).limit(1))[0]?.t
        : undefined;
      const [row] = await db.insert(seminars).values({ ...values, tenantId: tenant.id, ...(copied ? { emailTemplates: copied } : {}) }).returning({ id: seminars.id });
      savedId = row.id;
    }
    await syncSeminarConsultants(db, tenant.id, savedId);
    await audit({
      actor: adminActor(me),
      action: id ? "seminar.update" : "seminar.create",
      entityType: "seminar",
      entityId: savedId,
      details: { title, slug, status: values.status, startsAt: values.startsAt.toISOString(), listed: values.listed, distributionMode: values.distributionMode },
    });
  } catch (e) {
    if (isConstraintError(e, "seminars_tenant_slug_uq")) return { error: "Bu slug zaten kullanılıyor. Slug alanına farklı bir adres yazın. Girdiğiniz bilgiler korunuyor." };
    log.error("save seminar failed", { error: e });
    await audit({
      actor: adminActor(me),
      action: id ? "seminar.update_failed" : "seminar.create_failed",
      level: "error",
      entityType: "seminar",
      entityId: id || null,
      details: dbErrorDetails(e),
    });
    return { error: adminErrorMessage(e) };
  }
  revalidatePath("/admin");
  const draftKey = str(form, "draftKey");
  redirect(`/admin/seminars/${savedId}${draftKey ? `?saved=${encodeURIComponent(draftKey)}` : ""}`);
}

export async function duplicateSeminarAction(form: FormData) {
  const me = await requireAdmin();
  const tenant = await getTenant();
  const db = getDb();
  const [s] = await db.select().from(seminars).where(and(eq(seminars.id, str(form, "seminarId")), eq(seminars.tenantId, tenant.id))).limit(1);
  if (!s) return;
  let slug = `${s.slug}-kopya`;
  for (let i = 2; (await db.select({ id: seminars.id }).from(seminars).where(and(eq(seminars.tenantId, tenant.id), eq(seminars.slug, slug)))).length; i++) slug = `${s.slug}-kopya-${i}`;
  const { id: _id, createdAt: _c, ...rest } = s;
  void _id;
  void _c;
  const [row] = await db
    .insert(seminars)
    .values({ ...rest, slug, title: `${s.title} (kopya)`, status: "draft", listed: false, startsAt: new Date(s.startsAt.getTime() + 7 * 86400000) })
    .returning({ id: seminars.id });
  await syncSeminarConsultants(db, tenant.id, row.id);
  await audit({ actor: adminActor(me), action: "seminar.duplicate", entityType: "seminar", entityId: row.id, details: { from: s.id } });
  redirect(`/admin/seminars/${row.id}/edit`);
}

/** Bulk delete from the seminar list: each one is removed (no data) or moved to "Silinenler" (with data). One at a time (DB limit). */
export async function bulkDeleteSeminarsAction(form: FormData) {
  const me = await requireAdmin();
  const tenant = await getTenant();
  const db = getDb();
  const ids = [...new Set(form.getAll("ids").map(String))].slice(0, 200);
  const permanent = form.get("permanent") === "on" && str(form, "confirm").toLocaleUpperCase("tr") === PERMANENT_CONFIRM_WORD;
  let removed = 0;
  let trashed = 0;
  for (const id of ids) {
    const r = await deleteSeminar(db, tenant.id, id, { permanent });
    if (r.result === "not_found") continue;
    if (r.result === "removed") removed++;
    else trashed++;
    await audit({
      actor: adminActor(me),
      action: r.result === "removed" ? "seminar.purge" : "seminar.delete",
      level: "warn",
      entityType: "seminar",
      entityId: id,
      details: { result: r.result, title: r.title, prevStatus: r.prevStatus, registrations: r.regs, clicks: r.clicks, permanent, bulk: true },
    });
  }
  revalidatePath("/admin");
  const view = str(form, "view") === "trash" ? "view=trash&" : "";
  redirect(`/admin?${view}done=bulk&removed=${removed}&trashed=${trashed}`);
}

/** Restores a seminar from "Silinenler" with its previous status. */
export async function restoreSeminarAction(form: FormData) {
  const me = await requireAdmin();
  const tenant = await getTenant();
  const id = str(form, "id");
  const status = await restoreSeminar(getDb(), tenant.id, id);
  await audit({ actor: adminActor(me), action: "seminar.restore", entityType: "seminar", entityId: id, details: { ok: !!status, status } });
  revalidatePath("/admin");
  redirect(status ? `/admin/seminars/${id}?restored=1` : "/admin?view=trash");
}

export async function updatePoolMemberAction(form: FormData) {
  const me = await requireAdmin();
  const seminarId = str(form, "seminarId");
  const consultantId = str(form, "consultantId");
  const cap = str(form, "capacity");
  await getDb()
    .update(seminarConsultants)
    .set({ inPool: form.get("inPool") === "on", capacity: cap ? Math.max(0, parseInt(cap, 10)) : null })
    .where(and(eq(seminarConsultants.seminarId, seminarId), eq(seminarConsultants.consultantId, consultantId)));
  await audit({ actor: adminActor(me), action: "seminar.pool_update", entityType: "seminar", entityId: seminarId, details: { consultantId, inPool: form.get("inPool") === "on", capacity: cap || null } });
  revalidatePath(`/admin/seminars/${seminarId}`);
}

/** Accepts "calendly.com/x" too (adds https://). Returns { error } for anything that is not an http(s) link. */
function bookingUrlInput(form: FormData): { url: string | null } | { error: string } {
  let v = str(form, "bookingUrl");
  if (!v) return { url: null };
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  if (!z.url({ protocol: /^https?$/ }).safeParse(v).success) return { error: "Geçerli bir link girin (https://…)" };
  return { url: v };
}

/** Consultant's default booking link (used in every seminar without its own link). Inline edit on consultant screens. */
export async function updateConsultantBookingAction(form: FormData) {
  const me = await requireAdmin();
  const tenant = await getTenant();
  const consultantId = str(form, "consultantId");
  const parsed = bookingUrlInput(form);
  if ("error" in parsed) return parsed;
  const db = getDb();
  const updated = await db
    .update(consultants)
    .set({ bookingUrl: parsed.url })
    .where(and(eq(consultants.id, consultantId), eq(consultants.tenantId, tenant.id), isNull(consultants.deletedAt)))
    .returning({ id: consultants.id });
  if (!updated.length) return { error: "Danışman bulunamadı" };
  await audit({ actor: adminActor(me), action: "consultant.booking_update", entityType: "consultant", entityId: consultantId, details: { hasBookingUrl: !!parsed.url } });
  revalidatePath("/admin/consultants");
  revalidatePath(`/admin/consultants/${consultantId}`);
  revalidatePath("/admin/seminars/[id]", "page");
  return { ok: true };
}

/** Booking link for one consultant in one seminar only (empty = use the consultant's default). */
export async function updateSeminarBookingAction(form: FormData) {
  const me = await requireAdmin();
  const tenant = await getTenant();
  const seminarId = str(form, "seminarId");
  const consultantId = str(form, "consultantId");
  const parsed = bookingUrlInput(form);
  if ("error" in parsed) return parsed;
  const db = getDb();
  const [ok] = await db
    .select({ s: seminars.id, c: consultants.id })
    .from(seminars)
    .innerJoin(consultants, and(eq(consultants.id, consultantId), eq(consultants.tenantId, tenant.id)))
    .where(and(eq(seminars.id, seminarId), eq(seminars.tenantId, tenant.id)))
    .limit(1);
  if (!ok) return { error: "Seminer veya danışman bulunamadı" };
  await db
    .insert(seminarConsultants)
    .values({ seminarId, consultantId, bookingUrl: parsed.url })
    .onConflictDoUpdate({ target: [seminarConsultants.seminarId, seminarConsultants.consultantId], set: { bookingUrl: parsed.url } });
  await audit({ actor: adminActor(me), action: "seminar.booking_update", entityType: "seminar", entityId: seminarId, details: { consultantId, hasBookingUrl: !!parsed.url } });
  revalidatePath(`/admin/seminars/${seminarId}`);
  revalidatePath(`/admin/consultants/${consultantId}`);
  return { ok: true };
}

export async function reassignRegistrationAction(form: FormData) {
  const me = await requireAdmin();
  const tenant = await getTenant();
  const id = str(form, "registrationId");
  const consultantId = str(form, "consultantId") || null;
  if (consultantId) {
    const [c] = await getDb()
      .select({ id: consultants.id })
      .from(consultants)
      .where(and(eq(consultants.id, consultantId), eq(consultants.tenantId, tenant.id), isNull(consultants.deletedAt)))
      .limit(1);
    if (!c) return;
  }
  // Only a real change counts (and notifies the new consultant).
  const [r] = await getDb()
    .update(registrations)
    .set({ consultantId })
    .where(and(eq(registrations.id, id), eq(registrations.tenantId, tenant.id), sql`${registrations.consultantId} is distinct from ${consultantId}`))
    .returning({ seminarId: registrations.seminarId });
  await audit({ actor: adminActor(me), action: "registration.reassign", entityType: "registration", entityId: id, details: { consultantId, seminarId: r?.seminarId } });
  if (r && consultantId) await notifyConsultants(getDb(), { tenant, seminarId: r.seminarId, registrationIds: [id], via: "manual" });
  if (r) revalidatePath(`/admin/seminars/${r.seminarId}`);
}

/**
 * Inline correction of a registrant's name / email / phone / WhatsApp consent (seminar + consultant pages).
 * Only fields present in the form are touched. Returns { error } so the inline form can show it and keep the input.
 */
export async function updateRegistrantAction(form: FormData): Promise<{ error?: string; ok?: true }> {
  const me = await requireAdmin();
  const tenant = await getTenant();
  const id = str(form, "registrationId");
  const has = (k: string) => form.has(k);
  const patch: RegistrantPatch = {};
  if (has("firstName")) patch.firstName = str(form, "firstName");
  if (has("lastName")) patch.lastName = str(form, "lastName");
  if (has("email")) patch.email = str(form, "email");
  if (has("phone")) patch.phone = str(form, "phone");
  // Checkbox: only meaningful when the form rendered it (marker field), unchecked = no consent.
  if (has("whatsappConsentField")) patch.whatsappConsent = form.get("whatsappConsent") === "on";
  const res = await updateRegistrant(getDb(), tenant.id, id, patch);
  if (!res.ok) return { error: res.error };
  if (res.changed.length) {
    await audit({ actor: adminActor(me), action: "registration.update", entityType: "registration", entityId: id, details: { changed: res.changed, ...res.details } });
    revalidatePath(`/admin/seminars/${res.seminarId}`);
    revalidatePath(`/admin/seminars/${res.seminarId}/whatsapp`);
    if (res.consultantId) revalidatePath(`/admin/consultants/${res.consultantId}`);
  }
  return { ok: true };
}

/** Manual distribution: assign many registrations of one seminar to a consultant (or back to unassigned). */
export async function bulkAssignAction(form: FormData) {
  const me = await requireAdmin();
  const tenant = await getTenant();
  const db = getDb();
  const seminarId = str(form, "seminarId");
  const ids = form.getAll("ids").map(String).filter(Boolean).slice(0, 2000);
  const target = str(form, "consultantId");
  const consultantId = target === "none" ? null : target;
  if (!seminarId || ids.length === 0 || !target) return;
  if (consultantId) {
    const [c] = await db
      .select({ id: consultants.id })
      .from(consultants)
      .where(and(eq(consultants.id, consultantId), eq(consultants.tenantId, tenant.id), isNull(consultants.deletedAt)))
      .limit(1);
    if (!c) return;
    await db.insert(seminarConsultants).values({ seminarId, consultantId }).onConflictDoNothing();
  }
  const updated = await db
    .update(registrations)
    .set({ consultantId })
    .where(
      and(
        eq(registrations.tenantId, tenant.id),
        eq(registrations.seminarId, seminarId),
        inArray(registrations.id, ids),
        sql`${registrations.consultantId} is distinct from ${consultantId}`,
      ),
    )
    .returning({ id: registrations.id });
  await audit({ actor: adminActor(me), action: "registration.bulk_assign", entityType: "seminar", entityId: seminarId, details: { consultantId, count: updated.length } });
  // One summary email to the consultant for the whole batch.
  if (consultantId && updated.length) await notifyConsultants(db, { tenant, seminarId, registrationIds: updated.map((u) => u.id), via: "manual" });
  revalidatePath(`/admin/seminars/${seminarId}`);
}

export async function deleteRegistrationAction(form: FormData) {
  const me = await requireAdmin();
  const tenant = await getTenant();
  const id = str(form, "registrationId");
  const [r] = await getDb()
    .delete(registrations)
    .where(and(eq(registrations.id, id), eq(registrations.tenantId, tenant.id)))
    .returning({ seminarId: registrations.seminarId });
  await audit({ actor: adminActor(me), action: "registration.delete", level: "warn", entityType: "registration", entityId: id, details: { seminarId: r?.seminarId, found: !!r } });
  if (r) revalidatePath(`/admin/seminars/${r.seminarId}`);
}

/** Cancel a registration or undo it (reversible: data stays, reminders stop, stats skip it). */
export async function setRegistrationCancelledAction(form: FormData) {
  const me = await requireAdmin();
  const tenant = await getTenant();
  const id = str(form, "registrationId");
  const cancel = str(form, "cancel") === "1";
  const [r] = await getDb()
    .update(registrations)
    .set(cancel ? { cancelledAt: new Date(), cancelSource: "admin" } : { cancelledAt: null, cancelSource: null })
    .where(and(eq(registrations.id, id), eq(registrations.tenantId, tenant.id)))
    .returning({ seminarId: registrations.seminarId });
  await audit({ actor: adminActor(me), action: cancel ? "registration.cancel" : "registration.restore", entityType: "registration", entityId: id, details: { seminarId: r?.seminarId, source: "admin", found: !!r } });
  if (r) revalidatePath(`/admin/seminars/${r.seminarId}`);
  revalidatePath("/admin/inbox", "layout");
}

export async function resendEmailAction(form: FormData) {
  const me = await requireAdmin();
  const tenant = await getTenant();
  const db = getDb();
  const [row] = await db
    .select({ r: registrations, s: seminars })
    .from(registrations)
    .innerJoin(seminars, eq(seminars.id, registrations.seminarId))
    .where(and(eq(registrations.id, str(form, "registrationId")), eq(registrations.tenantId, tenant.id)))
    .limit(1);
  if (!row) return;
  const res = await sendRegistrationEmail(db, { tenant, seminar: row.s, registration: row.r, kind: "resend" });
  await audit({ actor: adminActor(me), action: "email.resend", entityType: "registration", entityId: row.r.id, details: { ok: res.ok } });
  revalidatePath(`/admin/seminars/${row.s.id}`);
}

// ---------- consultants ----------

export async function saveConsultantAction(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const tenant = await getTenant();
  const db = getDb();
  const id = str(form, "id");
  try {
    const name = str(form, "name");
    if (!name) return { error: "İsim zorunlu" };
    const code = slugify(str(form, "code") || name);
    if (!code) return { error: "Kod zorunlu" };
    const values = {
      name,
      code,
      email: str(form, "email") || null,
      phone: str(form, "phone") || null,
      bookingUrl: optUrl(form, "bookingUrl"),
      weight: Math.max(1, int(form, "weight", 1)),
      active: id ? form.get("active") === "on" : true,
    };
    let savedId = id;
    if (id) {
      await db
        .update(consultants)
        .set(values)
        .where(and(eq(consultants.id, id), eq(consultants.tenantId, tenant.id), isNull(consultants.deletedAt)));
    } else {
      const [row] = await db.insert(consultants).values({ ...values, tenantId: tenant.id }).returning({ id: consultants.id });
      savedId = row.id;
    }
    await audit({
      actor: adminActor(me),
      action: id ? "consultant.update" : "consultant.create",
      entityType: "consultant",
      entityId: savedId,
      details: { name, code, active: values.active, weight: values.weight, hasBookingUrl: !!values.bookingUrl },
    });
    // Make sure new/reactivated consultants take part in upcoming seminars.
    const list = await db.select({ id: seminars.id }).from(seminars).where(eq(seminars.tenantId, tenant.id));
    for (const s of list) await syncSeminarConsultants(db, tenant.id, s.id);
  } catch (e) {
    if (isConstraintError(e, "consultants_tenant_code_uq"))
      return { error: "Bu kod başka bir danışmanda (silinmişler dahil) kullanılıyor. Silinen danışmanı geri alabilir ya da başka kod seçebilirsin." };
    log.error("save consultant failed", { error: e });
    await audit({ actor: adminActor(me), action: "consultant.save_failed", level: "error", entityType: "consultant", details: dbErrorDetails(e) });
    return { error: adminErrorMessage(e) };
  }
  revalidatePath("/admin/consultants");
  if (id) redirect("/admin/consultants");
  return { ok: "Kaydedildi" };
}

export async function deleteConsultantAction(form: FormData) {
  const me = await requireAdmin();
  const tenant = await getTenant();
  const redistribute = form.get("redistribute") === "on";
  const reassigned: { registrationId: string; seminarId: string }[] = [];
  const result = await deleteConsultant(getDb(), tenant.id, str(form, "id"), { redistribute, reassigned });
  // Registrations moved to other pool consultants: tell each of them (one email per seminar and consultant).
  for (const seminarId of new Set(reassigned.map((x) => x.seminarId))) {
    await notifyConsultants(getDb(), { tenant, seminarId, registrationIds: reassigned.filter((x) => x.seminarId === seminarId).map((x) => x.registrationId), via: "pool" });
  }
  await audit({ actor: adminActor(me), action: "consultant.delete", level: "warn", entityType: "consultant", entityId: str(form, "id"), details: { result, redistribute } });
  revalidatePath("/admin/consultants");
  revalidatePath("/admin");
  redirect("/admin/consultants");
}

export async function restoreConsultantAction(form: FormData) {
  const me = await requireAdmin();
  const tenant = await getTenant();
  const ok = await restoreConsultant(getDb(), tenant.id, str(form, "id"));
  await audit({ actor: adminActor(me), action: "consultant.restore", entityType: "consultant", entityId: str(form, "id"), details: { ok } });
  revalidatePath("/admin/consultants");
}

// ---------- account ----------

export async function changePasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const current = String(form.get("current") ?? "");
  const next = String(form.get("next") ?? "");
  if (!(await verifyPassword(current, user.passwordHash))) {
    await audit({ actor: adminActor(user), action: "auth.password_change_failed", level: "warn", entityType: "admin_user", entityId: user.id });
    return { error: "Mevcut şifre hatalı" };
  }
  if (next.length < 12) return { error: "Yeni şifre en az 12 karakter olmalı" };
  if (next !== String(form.get("confirm") ?? "")) return { error: "Yeni şifreler eşleşmiyor" };
  await getDb().update(adminUsers).set({ passwordHash: await hashPassword(next) }).where(eq(adminUsers.id, user.id));
  await audit({ actor: adminActor(user), action: "auth.password_change", entityType: "admin_user", entityId: user.id });
  return { ok: "Şifre değiştirildi" };
}

// ---------- two-factor authentication (own account) ----------

export type TwoFactorState = FormState & {
  /** Setup in progress: secret + QR to scan. */
  setup?: { secret: string; uri: string; qr: string };
  /** Shown exactly once after enabling or regenerating. */
  recoveryCodes?: string[];
};

const ISSUER = "Almanya'da Emlak Admin";

/** Step 1: create a fresh secret (not active yet) and show the QR code. */
export async function startTwoFactorAction(_: TwoFactorState, form: FormData): Promise<TwoFactorState> {
  const me = await requireAdmin();
  if (me.totpEnabledAt) return { error: "İki adımlı doğrulama zaten açık." };
  if (!(await verifyPassword(String(form.get("password") ?? ""), me.passwordHash))) return { error: "Şifre hatalı" };
  const secret = generateSecret();
  await getDb().update(adminUsers).set({ totpSecret: secret, totpLastStep: null, totpFailedCount: 0, totpLockedUntil: null }).where(eq(adminUsers.id, me.id));
  const uri = otpauthUri(secret, me.email, ISSUER);
  return { setup: { secret, uri, qr: qrSvg(uri) } };
}

/** Step 2: the first code from the app proves the setup worked; then 2FA is on. */
export async function confirmTwoFactorAction(prev: TwoFactorState, form: FormData): Promise<TwoFactorState> {
  const me = await requireAdmin();
  if (me.totpEnabledAt) return { error: "İki adımlı doğrulama zaten açık." };
  if (!me.totpSecret) return { error: "Kurulum süresi doldu, lütfen baştan başlayın." };
  const step = await verifyTotp(me.totpSecret, str(form, "code"));
  if (step == null) return { ...prev, recoveryCodes: undefined, error: "Kod tutmadı. Uygulamadaki güncel 6 haneli kodu girin (telefonun saati otomatik olmalı)." };
  const codes = generateRecoveryCodes();
  await getDb()
    .update(adminUsers)
    .set({ totpEnabledAt: new Date(), totpLastStep: step, totpRecoveryHashes: await recoveryHashes(codes), totpFailedCount: 0, totpLockedUntil: null })
    .where(eq(adminUsers.id, me.id));
  await audit({ actor: adminActor(me), action: "auth.2fa_enable", level: "warn", entityType: "admin_user", entityId: me.id });
  revalidatePath("/admin/settings");
  return { ok: "İki adımlı doğrulama açıldı.", recoveryCodes: codes };
}

/** New set of recovery codes (old ones stop working). Needs a current code. */
export async function regenerateRecoveryCodesAction(_: TwoFactorState, form: FormData): Promise<TwoFactorState> {
  const me = await requireAdmin();
  const r = await checkSecondFactor(getDb(), me, str(form, "code"));
  if (!r.ok) return { error: r.reason === "locked" ? "Çok fazla hatalı kod, 15 dakika sonra tekrar deneyin." : "Kod hatalı" };
  const codes = generateRecoveryCodes();
  await getDb().update(adminUsers).set({ totpRecoveryHashes: await recoveryHashes(codes) }).where(eq(adminUsers.id, me.id));
  await audit({ actor: adminActor(me), action: "auth.2fa_recovery_regenerate", level: "warn", entityType: "admin_user", entityId: me.id });
  revalidatePath("/admin/settings");
  return { ok: "Yeni kurtarma kodları oluşturuldu. Eski kodlar artık geçersiz.", recoveryCodes: codes };
}

/** Turn 2FA off: needs the password and a current code (or recovery code). */
export async function disableTwoFactorAction(_: TwoFactorState, form: FormData): Promise<TwoFactorState> {
  const me = await requireAdmin();
  if (!(await verifyPassword(String(form.get("password") ?? ""), me.passwordHash))) return { error: "Şifre hatalı" };
  const r = await checkSecondFactor(getDb(), me, str(form, "code"));
  if (!r.ok) return { error: r.reason === "locked" ? "Çok fazla hatalı kod, 15 dakika sonra tekrar deneyin." : "Kod hatalı" };
  await getDb().update(adminUsers).set(TWO_FACTOR_OFF).where(eq(adminUsers.id, me.id));
  await audit({ actor: adminActor(me), action: "auth.2fa_disable", level: "warn", entityType: "admin_user", entityId: me.id });
  revalidatePath("/admin/settings");
  return { ok: "İki adımlı doğrulama kapatıldı." };
}

/** Superadmin: turn off another admin's 2FA (lost phone and no recovery codes). */
export async function resetAdminTwoFactorAction(form: FormData) {
  const me = await requireSuperadmin();
  const id = str(form, "id");
  if (id === me.id) return;
  const [u] = await getDb()
    .update(adminUsers)
    .set(TWO_FACTOR_OFF)
    .where(and(eq(adminUsers.id, id), eq(adminUsers.tenantId, me.tenantId)))
    .returning({ email: adminUsers.email });
  if (u) await audit({ actor: adminActor(me), action: "admin_user.2fa_reset", level: "warn", entityType: "admin_user", entityId: id, details: { email: u.email } });
  revalidatePath("/admin/users");
}

// ---------- admin users (superadmin only) ----------

export type UserFormState = FormState & { tempPassword?: string; forEmail?: string };

function tempPassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const b = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(b, (x) => alphabet[x % alphabet.length]).join("");
}

export async function createAdminAction(_: UserFormState, form: FormData): Promise<UserFormState> {
  const me = await requireSuperadmin();
  const email = str(form, "email").toLowerCase();
  if (!z.email().safeParse(email).success) return { error: "Geçerli bir e-posta girin" };
  const pw = tempPassword();
  try {
    await getDb()
      .insert(adminUsers)
      .values({ tenantId: me.tenantId, email, name: str(form, "name") || null, passwordHash: await hashPassword(pw), role: form.get("role") === "superadmin" ? "superadmin" : "admin" });
  } catch {
    return { error: "Bu e-posta ile bir admin zaten var" };
  }
  await audit({ actor: adminActor(me), action: "admin_user.create", level: "warn", entityType: "admin_user", details: { email, role: form.get("role") === "superadmin" ? "superadmin" : "admin" } });
  revalidatePath("/admin/users");
  return { ok: "Admin oluşturuldu", tempPassword: pw, forEmail: email };
}

export async function resetAdminPasswordAction(_: UserFormState, form: FormData): Promise<UserFormState> {
  const me = await requireSuperadmin();
  const id = str(form, "id");
  const pw = tempPassword();
  const [u] = await getDb()
    .update(adminUsers)
    .set({ passwordHash: await hashPassword(pw) })
    .where(and(eq(adminUsers.id, id), eq(adminUsers.tenantId, me.tenantId)))
    .returning({ email: adminUsers.email });
  if (!u) return { error: "Bulunamadı" };
  await audit({ actor: adminActor(me), action: "admin_user.password_reset", level: "warn", entityType: "admin_user", entityId: id, details: { email: u.email } });
  return { ok: "Şifre sıfırlandı", tempPassword: pw, forEmail: u.email };
}

export async function toggleAdminAction(form: FormData) {
  const me = await requireSuperadmin();
  const id = str(form, "id");
  if (id === me.id) return; // never lock yourself out
  const [u] = await getDb().select().from(adminUsers).where(and(eq(adminUsers.id, id), eq(adminUsers.tenantId, me.tenantId))).limit(1);
  if (!u) return;
  await getDb().update(adminUsers).set({ active: !u.active }).where(eq(adminUsers.id, id));
  await audit({ actor: adminActor(me), action: u.active ? "admin_user.deactivate" : "admin_user.activate", level: "warn", entityType: "admin_user", entityId: id, details: { email: u.email } });
  revalidatePath("/admin/users");
}

// ---------- settings ----------

export async function saveSettingsAction(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const tenant = await getTenant();
  try {
    await getDb()
      .update(tenants)
      .set({
        name: str(form, "name") || tenant.name,
        defaultBookingUrl: optUrl(form, "defaultBookingUrl"),
        senderName: str(form, "senderName") || null,
        senderEmail: str(form, "senderEmail") || null,
        replyToEmail: str(form, "replyToEmail") || null,
        inboundForwardTo: parseAddressList(str(form, "inboundForwardTo")).join(", ") || null,
        whatsappChannelUrl: optUrl(form, "whatsappChannelUrl"),
        afterRedirect: afterRedirectValue(form, "afterRedirect"),
        legal: {
          companyName: str(form, "companyName") || undefined,
          address: str(form, "address") || undefined,
          representative: str(form, "representative") || undefined,
          email: str(form, "legalEmail") || undefined,
          phone: str(form, "legalPhone") || undefined,
          register: str(form, "register") || undefined,
          vatId: str(form, "vatId") || undefined,
          dpoContact: str(form, "dpoContact") || undefined,
          permits: str(form, "permits") || undefined,
          disputeResolution: str(form, "disputeResolution") || undefined,
          dataAuthority: str(form, "dataAuthority") || undefined,
          contactTeam: str(form, "contactTeam") || undefined,
          erstinformation: str(form, "erstinformation") || undefined,
        },
      })
      .where(eq(tenants.id, tenant.id));
    await audit({ actor: adminActor(me), action: "settings.update", entityType: "tenant", entityId: tenant.id });
  } catch (e) {
    log.error("save settings failed", { error: e });
    await audit({ actor: adminActor(me), action: "settings.save_failed", level: "error", entityType: "tenant", details: dbErrorDetails(e) });
    return { error: adminErrorMessage(e) };
  }
  revalidatePath("/admin/settings");
  return { ok: "Kaydedildi" };
}

/**
 * Save, test or reset one email template: either the default for all seminars (scope "tenant", per language)
 * or one seminar's own version (scope "seminar"). Saving a text identical to what would apply anyway stores
 * nothing, so later improvements to the default still reach it.
 */
export async function saveEmailTemplateAction(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const tenant = await getTenant();
  const kind = str(form, "kind");
  if (!isTemplateKind(kind)) return { error: "Bilinmeyen e-posta türü." };
  const info = kindInfo(kind);
  const scope = str(form, "scope") === "seminar" ? "seminar" : "tenant";
  const intent = str(form, "intent");
  const db = getDb();
  let seminar: typeof seminars.$inferSelect | null = null;
  if (scope === "seminar") {
    [seminar] = await db.select().from(seminars).where(and(eq(seminars.id, str(form, "seminarId")), eq(seminars.tenantId, tenant.id))).limit(1);
    if (!seminar) return { error: "Seminer bulunamadı." };
  }
  const locale = seminar ? seminar.locale : str(form, "locale") === "de" ? "de" : "tr";
  const subject = String(form.get("subject") ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 200);
  const html = sanitizeTemplateHtml(String(form.get("html") ?? "").replace(/\r\n/g, "\n").trim());
  const off = info.optional && form.get("off") === "on";
  if (intent !== "reset" && kind !== "footer" && (!subject || !html.replace(/<[^>]+>/g, "").trim())) return { error: "Konu ve metin boş olamaz. Varsayılana dönmek için ilgili butonu kullanın." };

  // What applies when this level has no own version.
  const inherited =
    scope === "seminar" ? resolveTemplate(kind, locale, tenant.emailTemplates, {}) : { ...defaultTemplate(kind, locale), off: false };
  const own: EmailTemplate = {};
  if (subject !== inherited.subject.trim()) own.subject = subject;
  if (html !== inherited.html.trim()) own.html = html;
  if (off !== inherited.off) own.off = off;

  if (intent === "test") {
    const sem =
      seminar ??
      (
        await db
          .select()
          .from(seminars)
          .where(and(eq(seminars.tenantId, tenant.id), sql`${seminars.status} not in ('draft', 'deleted')`))
          .orderBy(sql`abs(extract(epoch from ${seminars.startsAt} - now()))`)
          .limit(1)
      )[0] ??
      sampleSeminar(locale);
    const rawTo = String(form.get("testTo") ?? "").split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
    const bad = rawTo.filter((x) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
    if (bad.length) return { error: `Geçersiz adres: ${bad.join(", ")}` };
    if (rawTo.length > 5) return { error: "En fazla 5 test alıcısı." };
    const recipients = rawTo.length ? [...new Set(rawTo.map((x) => x.toLowerCase()))] : [me.email];
    const p = String(form.get("testProvider") ?? "");
    const provider = isProvider(p) ? p : undefined;
    const results = [];
    for (const to of recipients) {
      results.push(
        kind === "consultant_notice"
          ? await sendConsultantNoticeTest({ tenant, seminar: { ...sem, locale }, to, override: { subject, html }, provider })
          : await sendTestEmail({ tenant, seminar: { ...sem, locale }, kind, to, override: { subject, html }, provider }),
      );
    }
    const failed = results.find((x) => !x.ok);
    const used = [...new Set(results.map((x) => x.provider).filter(Boolean))].join(", ");
    await audit({ actor: adminActor(me), action: "email_template.test", entityType: scope, entityId: seminar?.id ?? tenant.id, details: { kind, locale, ok: !failed, recipients: recipients.length, provider: used || null } });
    return failed
      ? { error: failed.error }
      : { ok: `Test e-postası ${recipients.join(", ")} adresine gönderildi${used ? ` (${used})` : ""}. Gelen kutusunu ve spam klasörünü kontrol edin.` };
  }

  try {
    if (scope === "seminar") {
      const next = { ...(seminar!.emailTemplates ?? {}) };
      if (intent === "reset" || !Object.keys(own).length) delete next[kind];
      else next[kind] = own;
      await db.update(seminars).set({ emailTemplates: next }).where(eq(seminars.id, seminar!.id));
    } else {
      const key = tenantTemplateKey(locale, kind);
      const next = { ...(tenant.emailTemplates ?? {}) };
      if (intent === "reset" || !Object.keys(own).length) delete next[key];
      else next[key] = own;
      await db.update(tenants).set({ emailTemplates: next }).where(eq(tenants.id, tenant.id));
    }
    await audit({
      actor: adminActor(me),
      action: intent === "reset" ? "email_template.reset" : "email_template.update",
      entityType: scope,
      entityId: seminar?.id ?? tenant.id,
      details: { kind, locale, fields: intent === "reset" ? [] : Object.keys(own) },
    });
  } catch (e) {
    log.error("save email template failed", { error: e });
    await audit({ actor: adminActor(me), action: "email_template.save_failed", level: "error", entityType: scope, details: dbErrorDetails(e) });
    return { error: adminErrorMessage(e) };
  }
  revalidatePath("/admin/emails");
  if (seminar) revalidatePath(`/admin/seminars/${seminar.id}/emails`);
  if (intent === "reset") return { ok: scope === "seminar" ? "Seminere özel şablon kaldırıldı; varsayılan şablon kullanılıyor." : "Yerleşik şablona dönüldü." };
  if (!Object.keys(own).length) return { ok: "Kaydedildi (varsayılanla aynı, ayrıca saklanmadı)." };
  return { ok: scope === "seminar" ? "Kaydedildi. Bu seminerin e-postaları bu şablonu kullanır." : "Kaydedildi. Seminere özel şablonu olmayan tüm seminerler bunu kullanır." };
}

/** Reminder schedule: default for all seminars (scope "tenant") or one seminar's own (scope "seminar"). */
export async function saveReminderScheduleAction(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const tenant = await getTenant();
  const db = getDb();
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("steps") ?? "[]"));
  } catch {
    return { error: "Takvim okunamadı. Sayfayı yenileyip tekrar deneyin." };
  }
  const steps = normalizeSteps(raw);
  if (Array.isArray(raw) && raw.length !== steps.length) {
    return { error: "Her hatırlatma farklı bir zamanda, en az 5 dakika ve en çok 30 gün önce olmalı. Girdikleriniz korunuyor." };
  }
  const sameAs = (a: { kind: string; beforeMin: number }[], b: { kind: string; beforeMin: number }[]) => JSON.stringify(a) === JSON.stringify(b);
  const times = new Set(steps.map((x) => x.beforeMin));
  if (times.size !== steps.length) return { error: "İki hatırlatma aynı zamanda olamaz. Girdikleriniz korunuyor." };
  try {
    if (str(form, "scope") === "seminar") {
      const [sem] = await db.select({ id: seminars.id }).from(seminars).where(and(eq(seminars.id, str(form, "seminarId")), eq(seminars.tenantId, tenant.id))).limit(1);
      if (!sem) return { error: "Seminer bulunamadı." };
      const own = form.get("own") === "on";
      await db.update(seminars).set({ reminderSteps: own ? steps : null }).where(eq(seminars.id, sem.id));
      await audit({ actor: adminActor(me), action: "reminders.update", entityType: "seminar", entityId: sem.id, details: { own, steps } });
      revalidatePath(`/admin/seminars/${sem.id}/emails`);
      revalidatePath(`/admin/seminars/${sem.id}`);
      return { ok: own ? "Kaydedildi. Bu seminer kendi hatırlatma takvimini kullanır." : "Kaydedildi. Bu seminer varsayılan takvimi kullanır." };
    }
    const value = sameAs(steps, BUILTIN_STEPS) ? null : steps;
    await db.update(tenants).set({ reminderSteps: value }).where(eq(tenants.id, tenant.id));
    await audit({ actor: adminActor(me), action: "reminders.update", entityType: "tenant", entityId: tenant.id, details: { steps } });
  } catch (e) {
    log.error("save reminder schedule failed", { error: e });
    await audit({ actor: adminActor(me), action: "reminders.save_failed", level: "error", details: dbErrorDetails(e) });
    return { error: adminErrorMessage(e) };
  }
  revalidatePath("/admin/emails");
  return { ok: "Kaydedildi. Kendi takvimi olmayan tüm seminerler bu takvimi kullanır." };
}

// ---------- SMTP2GO plan limits ----------

/** Save the SMTP2GO plan limits (0 = no limit) and drop the quota alert if usage is now fine. */
export async function saveSmtp2goLimitsAction(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const parse = (k: string) => {
    const v = str(form, k).replace(/[.\s]/g, "");
    return /^\d{1,9}$/.test(v) ? Number(v) : null;
  };
  const monthlyLimit = parse("monthlyLimit");
  const dailyLimit = parse("dailyLimit");
  if (monthlyLimit === null || dailyLimit === null) return { error: "Limitler 0 veya pozitif tam sayı olmalı (0 = limit yok)" };
  const db = getDb();
  await saveSmtp2goLimits(db, { monthlyLimit, dailyLimit });
  const u = await smtp2goUsage(db).catch(() => null);
  const cleared = !!u && smtp2goShare(u) < 0.8;
  if (cleared) await clearAlerts(db, ["email.smtp2go_quota"]);
  await audit({ actor: adminActor(me), action: "settings.smtp2go_limits", entityType: "tenant", details: { monthlyLimit, dailyLimit, alertCleared: cleared } });
  revalidatePath("/admin", "layout");
  return { ok: cleared ? "Kaydedildi, limit uyarısı kaldırıldı" : "Kaydedildi" };
}
