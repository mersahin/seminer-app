import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db";
import { registrations } from "@/db/schema";
import { isConstraintError } from "./db-errors";
import { maskEmail } from "./privacy";
import { maskPhone, normalizePhone } from "./phone";
import { normalizeEmail } from "./tokens";

/** Fields an admin may correct on a registration. Omitted keys are left unchanged. */
export type RegistrantPatch = {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  whatsappConsent?: boolean;
};

export type RegistrantEditResult =
  | { ok: true; seminarId: string; consultantId: string | null; changed: string[]; details: Record<string, unknown> }
  | { ok: false; error: string };

const emailSchema = z.email();

/**
 * Validate + apply an admin correction (DSGVO Art. 16 rectification). Rules:
 * - names required, max 100 chars; email valid and still unique within the seminar;
 * - phone normalised to E.164 (DE/TR rules, see lib/phone), empty = remove;
 * - WhatsApp consent is only kept when there is a phone number.
 * Returns masked old/new values for the audit log (never plain personal data).
 */
export async function updateRegistrant(db: DB, tenantId: string, id: string, patch: RegistrantPatch): Promise<RegistrantEditResult> {
  const [cur] = await db
    .select()
    .from(registrations)
    .where(and(eq(registrations.id, id), eq(registrations.tenantId, tenantId)))
    .limit(1);
  if (!cur) return { ok: false, error: "Kayıt bulunamadı (silinmiş olabilir)." };

  const set: Partial<typeof registrations.$inferInsert> = {};
  const details: Record<string, unknown> = { seminarId: cur.seminarId };
  const changed: string[] = [];

  for (const k of ["firstName", "lastName"] as const) {
    const v = patch[k];
    if (v === undefined) continue;
    const t = v.trim().replace(/\s+/g, " ");
    if (!t) return { ok: false, error: k === "firstName" ? "Ad boş olamaz." : "Soyad boş olamaz." };
    if (t.length > 100) return { ok: false, error: "İsim en fazla 100 karakter olabilir." };
    if (t !== cur[k]) {
      set[k] = t;
      changed.push(k);
      details[k] = { from: `${cur[k].slice(0, 1)}…`, to: `${t.slice(0, 1)}…` };
    }
  }

  if (patch.email !== undefined) {
    const e = patch.email.trim();
    if (!emailSchema.safeParse(e).success) return { ok: false, error: "Geçerli bir e-posta adresi girin." };
    const n = normalizeEmail(e);
    if (e !== cur.email) {
      if (n !== cur.emailNormalized) {
        const [other] = await db
          .select({ id: registrations.id })
          .from(registrations)
          .where(and(eq(registrations.seminarId, cur.seminarId), eq(registrations.emailNormalized, n), ne(registrations.id, cur.id)))
          .limit(1);
        if (other) return { ok: false, error: "Bu e-posta adresiyle bu seminere zaten başka bir kayıt var." };
      }
      set.email = e;
      set.emailNormalized = n;
      changed.push("email");
      details.email = { from: maskEmail(cur.email), to: maskEmail(e) };
    }
  }

  let phone = cur.phone;
  if (patch.phone !== undefined) {
    const p = normalizePhone(patch.phone);
    if (p && !p.ok) return { ok: false, error: p.error };
    phone = p ? p.e164 : null;
    if (phone !== cur.phone) {
      set.phone = phone;
      changed.push("phone");
      details.phone = { from: maskPhone(cur.phone), to: maskPhone(phone) };
    }
  }

  const wantWa = (patch.whatsappConsent ?? cur.whatsappConsent) && !!phone;
  if (wantWa !== cur.whatsappConsent) {
    set.whatsappConsent = wantWa;
    changed.push("whatsappConsent");
    details.whatsappConsent = { from: cur.whatsappConsent, to: wantWa };
  }

  if (changed.length) {
    try {
      await db.update(registrations).set(set).where(and(eq(registrations.id, cur.id), eq(registrations.tenantId, tenantId)));
    } catch (e) {
      if (isConstraintError(e, "registrations_seminar_email_uq")) return { ok: false, error: "Bu e-posta adresiyle bu seminere zaten başka bir kayıt var." };
      throw e;
    }
  }
  return { ok: true, seminarId: cur.seminarId, consultantId: cur.consultantId, changed, details };
}
