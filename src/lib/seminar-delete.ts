import { and, desc, eq, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { auditLog, linkClicks, registrations, seminars } from "@/db/schema";

/** Typed confirmation for removing a seminar with data for good (checked on the server). */
export const PERMANENT_CONFIRM_WORD = "SİL";

export type SeminarStatus = "draft" | "published" | "archived" | "deleted";
export type SeminarDeleteResult = "not_found" | "removed" | "trashed";

/** Registrations and link clicks of one seminar (2 queries, run one after the other). */
export async function seminarDataCounts(db: DB, seminarId: string) {
  const count = sql<number>`count(*)::int`;
  const [r] = await db.select({ n: count }).from(registrations).where(eq(registrations.seminarId, seminarId));
  const [c] = await db.select({ n: count }).from(linkClicks).where(eq(linkClicks.seminarId, seminarId));
  return { regs: Number(r?.n ?? 0), clicks: Number(c?.n ?? 0) };
}

/**
 * Deletes a seminar.
 * - No registrations and no link clicks (e.g. a draft that was never shared): removed for good, the slug is free again.
 * - With data: moved to "Silinenler" (status "deleted"). Links stop working, no reminders go out, it is hidden
 *   from lists and stats, but registrations are kept and it can be restored.
 * - `permanent`: removed for good together with its registrations, link clicks and sent-email records (FK cascade).
 */
export async function deleteSeminar(
  db: DB,
  tenantId: string,
  id: string,
  opts: { permanent?: boolean } = {},
): Promise<{ result: SeminarDeleteResult; title?: string; prevStatus?: string; regs?: number; clicks?: number }> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { result: "not_found" };
  const [s] = await db
    .select({ id: seminars.id, title: seminars.title, status: seminars.status })
    .from(seminars)
    .where(and(eq(seminars.id, id), eq(seminars.tenantId, tenantId)))
    .limit(1);
  if (!s) return { result: "not_found" };
  const { regs, clicks } = await seminarDataCounts(db, s.id);
  const base = { title: s.title, prevStatus: s.status, regs, clicks };
  if (opts.permanent || regs + clicks === 0) {
    await db.delete(seminars).where(and(eq(seminars.id, s.id), eq(seminars.tenantId, tenantId)));
    return { result: "removed", ...base };
  }
  if (s.status !== "deleted") {
    await db.update(seminars).set({ status: "deleted", listed: false }).where(eq(seminars.id, s.id));
  }
  return { result: "trashed", ...base };
}

/**
 * Brings a seminar back from "Silinenler" with the status it had before (read from the audit log),
 * or as a draft when that is unknown. Returns the new status, or null when there was nothing to restore.
 */
export async function restoreSeminar(db: DB, tenantId: string, id: string): Promise<SeminarStatus | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [last] = await db
    .select({ details: auditLog.details })
    .from(auditLog)
    .where(and(eq(auditLog.entityType, "seminar"), eq(auditLog.entityId, id), eq(auditLog.action, "seminar.delete")))
    .orderBy(desc(auditLog.createdAt))
    .limit(1);
  const prev = last?.details?.prevStatus;
  const status: SeminarStatus = prev === "published" || prev === "archived" ? prev : "draft";
  const rows = await db
    .update(seminars)
    .set({ status })
    .where(and(eq(seminars.id, id), eq(seminars.tenantId, tenantId), eq(seminars.status, "deleted")))
    .returning({ id: seminars.id });
  return rows.length ? status : null;
}
