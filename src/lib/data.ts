import { and, asc, eq, gt, isNull, ne, notInArray } from "drizzle-orm";
import { log } from "./log";
import { connection } from "next/server";
import { cache } from "react";
import { getDb } from "@/db";
import { consultants, linkClicks, seminarConsultants, seminars, tenants } from "@/db/schema";
import { resolveBooking } from "./booking";
import { getEnv } from "./env";

export type Tenant = typeof tenants.$inferSelect;
export type Seminar = typeof seminars.$inferSelect;
export type Consultant = typeof consultants.$inferSelect;

/** MVP: single tenant resolved from env. Later: resolve by request hostname. */
export const getTenant = cache(async (): Promise<Tenant> => {
  await connection(); // tenant data is request-time only; never prerender at build
  const db = getDb();
  const slug = getEnv().DEFAULT_TENANT_SLUG!;
  const [tenant] = await db.select().from(tenants).where(eq(tenants.slug, slug)).limit(1);
  if (!tenant) throw new Error(`Tenant "${slug}" not found. Run the seed script.`);
  return tenant;
});

/** Cached per request: page, metadata and share image read the same row. */
export const getPublicSeminar = cache(async (tenantId: string, slug: string) => {
  const [s] = await getDb()
    .select()
    .from(seminars)
    .where(and(eq(seminars.tenantId, tenantId), eq(seminars.slug, slug), notInArray(seminars.status, ["draft", "deleted"])))
    .limit(1);
  return s ?? null;
});

/** A deleted consultant's code resolves to nothing, so old links behave like the seminar's default link. */
export const getConsultantByCode = cache(async (tenantId: string, code: string) => {
  const [c] = await getDb()
    .select()
    .from(consultants)
    .where(and(eq(consultants.tenantId, tenantId), eq(consultants.code, code.toLowerCase()), isNull(consultants.deletedAt)))
    .limit(1);
  return c ?? null;
});

/** Deleted consultants resolve to null, so their registrants are sent to the default booking link. */
export async function getConsultant(id: string | null) {
  if (!id) return null;
  const [c] = await getDb().select().from(consultants).where(and(eq(consultants.id, id), isNull(consultants.deletedAt))).limit(1);
  return c ?? null;
}

/** Next published seminar starting after `after`. Used when a link outlives its seminar. */
export async function getNextSeminar(tenantId: string, after: Date, excludeId: string) {
  const [s] = await getDb()
    .select()
    .from(seminars)
    .where(
      and(
        eq(seminars.tenantId, tenantId),
        eq(seminars.status, "published"),
        gt(seminars.startsAt, after),
        ne(seminars.id, excludeId),
      ),
    )
    .orderBy(asc(seminars.startsAt))
    .limit(1);
  return s ?? null;
}

/**
 * Always read at redirect time, so a booking link changed in the admin panel applies to every link already shared.
 * Order: link set for this consultant in this seminar -> consultant's default -> seminar default -> tenant default.
 * Without a consultant (unassigned pool registrant, deleted consultant, general link) the seminar's
 * pool fallback (e.g. a coordinator's WhatsApp) wins over the default booking link.
 */
export function bookingUrlFor(tenant: Tenant, seminar: Seminar, consultant: Consultant | null, seminarOverride?: string | null): string | null {
  return resolveBooking({
    hasConsultant: !!consultant,
    seminarOverride,
    consultantDefault: consultant?.bookingUrl,
    poolFallbackUrl: seminar.poolFallbackUrl,
    seminarDefault: seminar.defaultBookingUrl,
    tenantDefault: tenant.defaultBookingUrl,
  }).url;
}

/** Booking link set for this consultant in this seminar only (null = none). */
export async function getSeminarBookingOverride(seminarId: string, consultantId: string | null | undefined): Promise<string | null> {
  if (!consultantId) return null;
  const [row] = await getDb()
    .select({ url: seminarConsultants.bookingUrl })
    .from(seminarConsultants)
    .where(and(eq(seminarConsultants.seminarId, seminarId), eq(seminarConsultants.consultantId, consultantId)))
    .limit(1);
  return row?.url ?? null;
}

/** Where every link goes once the post-seminar booking window is over (WhatsApp channel; stage-4 redirect wins, see afterRedirectFor). */
export function afterUrlFor(tenant: Tenant, seminar: Seminar): string | null {
  return seminar.whatsappChannelUrl || tenant.whatsappChannelUrl || null;
}

/** Stage-4 setting (WhatsApp number or URL): the seminar's own, else the global default. Resolve with afterRedirectUrl. */
export function afterRedirectFor(tenant: Tenant, seminar: Seminar): string | null {
  return seminar.afterRedirect?.trim() || tenant.afterRedirect?.trim() || null;
}

export async function logClick(row: typeof linkClicks.$inferInsert) {
  try {
    await getDb().insert(linkClicks).values(row);
  } catch (e) {
    log.error("click log failed", { error: e });
  }
}
