import { and, eq, isNull, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { consultants, registrations, seminarConsultants, seminars } from "@/db/schema";
import { choosePoolConsultant, type PoolCandidate } from "./pool";
import { normalizeEmail, personalCode } from "./tokens";
import { normalizePhone } from "./phone";

export const CONSENT_VERSION = "2026-12-14";

export type RegistrationInput = {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  answers?: Record<string, string | boolean>;
  timezone?: string | null;
  marketingConsent?: boolean;
  whatsappConsent?: boolean;
  contactConsent?: boolean;
  /** Traffic source (lib/channel.ts). */
  channel?: string | null;
};

export type Registration = typeof registrations.$inferSelect;

export type CreateResult =
  | { status: "created"; registration: Registration }
  | { status: "duplicate"; registration: Registration; reactivated?: boolean };

export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

export async function pickPoolConsultant(tx: Tx, seminarId: string): Promise<string | null> {
  // Manual distribution: pool registrants stay unassigned until an admin assigns them.
  const [mode] = await tx.select({ m: seminars.distributionMode }).from(seminars).where(eq(seminars.id, seminarId)).limit(1);
  if (mode?.m === "manual") return null;
  // Lock the seminar's pool rows so concurrent registrations are serialised.
  const rows = await tx.execute<{
    consultant_id: string;
    weight: number;
    capacity: number | null;
    last_pool_assigned_at: Date | string | null;
  }>(sql`
    select sc.consultant_id, c.weight, sc.capacity, sc.last_pool_assigned_at
    from seminar_consultants sc
    join consultants c on c.id = sc.consultant_id
    where sc.seminar_id = ${seminarId} and sc.in_pool = true and c.active = true and c.deleted_at is null
    order by sc.consultant_id
    for update of sc
  `);
  if (rows.length === 0) return null;
  const counts = await tx
    .select({ consultantId: registrations.consultantId, n: sql<number>`count(*)::int` })
    .from(registrations)
    .where(eq(registrations.seminarId, seminarId))
    .groupBy(registrations.consultantId);
  const countMap = new Map(counts.map((c) => [c.consultantId, Number(c.n)]));
  const candidates: PoolCandidate[] = rows.map((r) => ({
    consultantId: r.consultant_id,
    weight: Number(r.weight),
    capacity: r.capacity == null ? null : Number(r.capacity),
    count: countMap.get(r.consultant_id) ?? 0,
    lastPoolAssignedAt: r.last_pool_assigned_at ? new Date(r.last_pool_assigned_at) : null,
  }));
  const chosen = choosePoolConsultant(candidates);
  if (chosen) {
    await tx
      .update(seminarConsultants)
      .set({ lastPoolAssignedAt: sql`clock_timestamp()` })
      .where(and(eq(seminarConsultants.seminarId, seminarId), eq(seminarConsultants.consultantId, chosen)));
  }
  return chosen;
}

class DuplicateError extends Error {}

function isConstraint(e: unknown, name: string): boolean {
  for (let cur = e as { constraint_name?: string; message?: string; cause?: unknown } | undefined, i = 0; cur && i < 4; cur = cur.cause as typeof cur, i++) {
    if (cur.constraint_name === name || cur.message?.includes(name)) return true;
  }
  return false;
}

export async function findRegistration(db: DB, seminarId: string, email: string) {
  const [existing] = await db
    .select()
    .from(registrations)
    .where(and(eq(registrations.seminarId, seminarId), eq(registrations.emailNormalized, normalizeEmail(email))))
    .limit(1);
  return existing ?? null;
}

export async function createRegistration(
  db: DB,
  args: {
    tenantId: string;
    seminarId: string;
    consultantId?: string | null;
    /** Registrant whose invite link was used (lib/invite.ts); the caller resolves the inherited consultant. */
    invitedByRegistrationId?: string | null;
    input: RegistrationInput;
  },
): Promise<CreateResult> {
  const { tenantId, seminarId, input } = args;
  const emailNormalized = normalizeEmail(input.email);
  // Store a recognisable number in one canonical form (+49…/+90…); anything else stays as typed
  // (never reject a registration over the phone format).
  const parsedPhone = normalizePhone(input.phone);
  const phone = parsedPhone?.ok ? parsedPhone.e164 : input.phone?.trim() || null;

  const existing = await findRegistration(db, seminarId, emailNormalized);
  if (existing) {
    // Registering again after a cancellation (e.g. a declined calendar invite) means they want to come after all.
    if (existing.cancelledAt) {
      await db.update(registrations).set({ cancelledAt: null, cancelSource: null }).where(eq(registrations.id, existing.id));
      return { status: "duplicate", registration: { ...existing, cancelledAt: null, cancelSource: null }, reactivated: true };
    }
    return { status: "duplicate", registration: existing };
  }

  for (let attempt = 0; ; attempt++) {
  try {
    const registration = await db.transaction(async (tx) => {
      let consultantId = args.consultantId ?? null;
      let source: Registration["source"] = "consultant_link";
      if (consultantId) {
        await tx.insert(seminarConsultants).values({ seminarId, consultantId }).onConflictDoNothing();
      } else {
        source = "pool";
        consultantId = await pickPoolConsultant(tx, seminarId);
      }
      const [row] = await tx
        .insert(registrations)
        .values({
          tenantId,
          seminarId,
          consultantId,
          source,
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          email: input.email.trim(),
          emailNormalized,
          phone,
          answers: input.answers ?? {},
          timezone: input.timezone || null,
          token: personalCode(),
          inviteCode: personalCode(),
          invitedByRegistrationId: args.invitedByRegistrationId ?? null,
          consentPrivacyAt: new Date(),
          consentVersion: CONSENT_VERSION,
          marketingConsent: input.marketingConsent ?? false,
          whatsappConsent: !!(input.whatsappConsent && phone),
          contactConsent: input.contactConsent ?? false,
          channel: input.channel ?? null,
        })
        .onConflictDoNothing({ target: [registrations.seminarId, registrations.emailNormalized] })
        .returning();
      if (!row) throw new DuplicateError();
      return row;
    });
    return { status: "created", registration };
  } catch (e) {
    if (e instanceof DuplicateError) {
      const dup = await findRegistration(db, seminarId, emailNormalized);
      if (dup) return { status: "duplicate", registration: dup };
    }
    // Short codes can collide: retry with a fresh one.
    if (attempt < 6 && (isConstraint(e, "registrations_token_unique") || isConstraint(e, "registrations_invite_code_unique"))) continue;
    throw e;
  }
  }
}

/** Adds every active consultant of the tenant to the seminar (idempotent). */
export async function syncSeminarConsultants(db: DB, tenantId: string, seminarId: string) {
  const list = await db
    .select({ id: consultants.id })
    .from(consultants)
    .where(and(eq(consultants.tenantId, tenantId), eq(consultants.active, true), isNull(consultants.deletedAt)));
  if (list.length === 0) return;
  await db
    .insert(seminarConsultants)
    .values(list.map((c) => ({ seminarId, consultantId: c.id })))
    .onConflictDoNothing();
}
