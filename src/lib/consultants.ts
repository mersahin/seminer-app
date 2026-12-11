import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { consultants, linkClicks, registrations, seminarConsultants, seminars } from "@/db/schema";
import { phaseBoundaries } from "./phase";
import { pickPoolConsultant, syncSeminarConsultants } from "./registration";

export type DeleteResult = "not_found" | "removed" | "archived";

/**
 * Deletes a consultant.
 * Without any registrations or clicks the row is removed for good, so the code is free again.
 * Otherwise it is soft-deleted: hidden from the panel, its links act like the seminar's default link,
 * its registrants are sent to the default booking link, and past stats keep its name.
 * With `redistribute`, registrations of seminars that have not ended yet go to the other pool consultants.
 */
export async function deleteConsultant(
  db: DB,
  tenantId: string,
  id: string,
  opts: { redistribute?: boolean; now?: Date; /** Filled with the registrations that got a new pool consultant. */ reassigned?: { registrationId: string; seminarId: string }[] } = {},
): Promise<DeleteResult> {
  const now = opts.now ?? new Date();
  const [c] = await db
    .select({ id: consultants.id })
    .from(consultants)
    .where(and(eq(consultants.id, id), eq(consultants.tenantId, tenantId), isNull(consultants.deletedAt)))
    .limit(1);
  if (!c) return "not_found";

  const count = sql<number>`count(*)::int`;
  const [[regCount], [clickCount]] = await Promise.all([
    db.select({ n: count }).from(registrations).where(eq(registrations.consultantId, c.id)),
    db.select({ n: count }).from(linkClicks).where(eq(linkClicks.consultantId, c.id)),
  ]);
  if (Number(regCount.n) + Number(clickCount.n) === 0) {
    await db.delete(consultants).where(eq(consultants.id, c.id));
    return "removed";
  }

  const open = opts.redistribute
    ? (await db.select().from(seminars).where(eq(seminars.tenantId, tenantId))).filter((s) => phaseBoundaries(s).endAt > now)
    : [];
  await db.transaction(async (tx) => {
    await tx.update(consultants).set({ deletedAt: now, active: false }).where(eq(consultants.id, c.id));
    await tx.update(seminarConsultants).set({ inPool: false }).where(eq(seminarConsultants.consultantId, c.id));
    if (open.length === 0) return;
    const regs = await tx
      .select({ id: registrations.id, seminarId: registrations.seminarId })
      .from(registrations)
      .where(and(eq(registrations.consultantId, c.id), inArray(registrations.seminarId, open.map((s) => s.id))));
    for (const r of regs) {
      const next = await pickPoolConsultant(tx, r.seminarId);
      await tx.update(registrations).set({ consultantId: next, source: "pool" }).where(eq(registrations.id, r.id));
      if (next) opts.reassigned?.push({ registrationId: r.id, seminarId: r.seminarId });
    }
  });
  return "archived";
}

/** Brings a soft-deleted consultant back: active again, in the pool, and in every seminar. */
export async function restoreConsultant(db: DB, tenantId: string, id: string): Promise<boolean> {
  const [c] = await db
    .update(consultants)
    .set({ deletedAt: null, active: true })
    .where(and(eq(consultants.id, id), eq(consultants.tenantId, tenantId)))
    .returning({ id: consultants.id });
  if (!c) return false;
  await db.update(seminarConsultants).set({ inPool: true }).where(eq(seminarConsultants.consultantId, c.id));
  const list = await db.select({ id: seminars.id }).from(seminars).where(eq(seminars.tenantId, tenantId));
  for (const s of list) await syncSeminarConsultants(db, tenantId, s.id);
  return true;
}
