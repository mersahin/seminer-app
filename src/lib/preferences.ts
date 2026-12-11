import { and, eq, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { emailPreferences, registrations, seminars } from "@/db/schema";
import { audit } from "./audit";
import { getEnv } from "./env";
import { ALL, afterNewRegistration } from "./unsubscribe";
import { unsubscribeSecret, verifyUnsubscribeToken } from "./unsubscribe-token";

export type PreferenceTarget = {
  registrationId: string;
  tenantId: string;
  emailNormalized: string;
  firstName: string;
  locale: string;
  unsubscribed: string[];
};

/** Who an unsubscribe link belongs to, with their current choice; null for a bad or stale link. */
export async function preferenceTarget(db: DB, token: string): Promise<PreferenceTarget | null> {
  const id = verifyUnsubscribeToken(unsubscribeSecret(getEnv().AUTH_SECRET), token);
  if (!id) return null;
  const [r] = await db
    .select({ id: registrations.id, tenantId: registrations.tenantId, emailNormalized: registrations.emailNormalized, firstName: registrations.firstName, locale: seminars.locale })
    .from(registrations)
    .innerJoin(seminars, eq(seminars.id, registrations.seminarId))
    .where(eq(registrations.id, id))
    .limit(1);
  if (!r) return null;
  const [p] = await db
    .select({ unsubscribed: emailPreferences.unsubscribed })
    .from(emailPreferences)
    .where(and(eq(emailPreferences.tenantId, r.tenantId), eq(emailPreferences.emailNormalized, r.emailNormalized)))
    .limit(1);
  return { registrationId: r.id, tenantId: r.tenantId, emailNormalized: r.emailNormalized, firstName: r.firstName, locale: r.locale, unsubscribed: p?.unsubscribed ?? [] };
}

/**
 * Store the choice for this address (all seminars of the tenant). Leaving "updates" (or everything) also
 * withdraws the optional news / WhatsApp consent on every registration of the address; leaving everything
 * withdraws the contact consent too.
 */
export async function savePreferences(db: DB, target: PreferenceTarget, unsubscribed: string[], via: "page" | "one_click") {
  await db
    .insert(emailPreferences)
    .values({ tenantId: target.tenantId, emailNormalized: target.emailNormalized, unsubscribed })
    .onConflictDoUpdate({ target: [emailPreferences.tenantId, emailPreferences.emailNormalized], set: { unsubscribed, updatedAt: new Date() } });
  const all = unsubscribed.includes(ALL);
  if (all || unsubscribed.includes("updates")) {
    await db
      .update(registrations)
      .set(all ? { marketingConsent: false, whatsappConsent: false, contactConsent: false } : { marketingConsent: false, whatsappConsent: false })
      .where(and(eq(registrations.tenantId, target.tenantId), eq(registrations.emailNormalized, target.emailNormalized)));
  }
  await audit({
    actor: { type: "public", tenantId: target.tenantId },
    action: "email.preferences",
    entityType: "registration",
    entityId: target.registrationId,
    details: { unsubscribed, via },
  });
}

/** A new sign-up asks for this seminar's emails: lift reminder/follow-up opt-outs of that address. */
export async function onNewRegistration(db: DB, tenantId: string, emailNormalized: string, optedIntoUpdates: boolean) {
  const [p] = await db
    .select({ unsubscribed: emailPreferences.unsubscribed })
    .from(emailPreferences)
    .where(and(eq(emailPreferences.tenantId, tenantId), eq(emailPreferences.emailNormalized, emailNormalized)))
    .limit(1);
  if (!p?.unsubscribed.length) return;
  await db
    .update(emailPreferences)
    .set({ unsubscribed: afterNewRegistration(p.unsubscribed, optedIntoUpdates), updatedAt: sql`now()` })
    .where(and(eq(emailPreferences.tenantId, tenantId), eq(emailPreferences.emailNormalized, emailNormalized)));
}
