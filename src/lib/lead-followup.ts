import { and, desc, eq, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { leadFollowups, leadNotes } from "@/db/schema";

/**
 * Lead follow-up (CRM-lite): a status, a "contact again on" day and internal notes per lead
 * (e-mail address). Keyed like the Leadler list, so it survives new registrations of the same person.
 */
export { FOLLOWUP_STATUSES, followupStatusLabel, isFollowupStatus, type FollowupStatus } from "./lead-followup-status";
import type { FollowupStatus } from "./lead-followup-status";

/** "YYYY-MM-DD" or null; anything else is rejected. */
export function parseDay(v: unknown): string | null | undefined {
  if (v == null || v === "") return null;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const d = new Date(`${v}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? undefined : v;
}

/** Today's calendar day in Berlin, "YYYY-MM-DD" (follow-up days are Berlin days). */
export function berlinToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export const NOTE_MAX = 4000;

export type LeadFollowup = { status: FollowupStatus; followUpOn: string | null; updatedAt: Date | null };
export type LeadNote = { id: string; body: string; author: string | null; createdAt: Date };

export async function getFollowup(db: DB, tenantId: string, em: string): Promise<{ followup: LeadFollowup; notes: LeadNote[] }> {
  const [f] = await db.select().from(leadFollowups).where(and(eq(leadFollowups.tenantId, tenantId), eq(leadFollowups.emailNormalized, em))).limit(1);
  const notes = await db
    .select({ id: leadNotes.id, body: leadNotes.body, author: leadNotes.authorLabel, createdAt: leadNotes.createdAt })
    .from(leadNotes)
    .where(and(eq(leadNotes.tenantId, tenantId), eq(leadNotes.emailNormalized, em)))
    .orderBy(desc(leadNotes.createdAt))
    .limit(200);
  return { followup: f ? { status: f.status, followUpOn: f.followUpOn, updatedAt: f.updatedAt } : { status: "new", followUpOn: null, updatedAt: null }, notes };
}

export async function saveFollowup(db: DB, tenantId: string, em: string, v: { status: FollowupStatus; followUpOn: string | null }, adminId: string) {
  await db
    .insert(leadFollowups)
    .values({ tenantId, emailNormalized: em, status: v.status, followUpOn: v.followUpOn, updatedBy: adminId })
    .onConflictDoUpdate({
      target: [leadFollowups.tenantId, leadFollowups.emailNormalized],
      set: { status: v.status, followUpOn: v.followUpOn, updatedBy: adminId, updatedAt: sql`now()` },
    });
}

export async function addNote(db: DB, tenantId: string, em: string, body: string, admin: { id: string; email: string }) {
  await db.insert(leadNotes).values({ tenantId, emailNormalized: em, body: body.slice(0, NOTE_MAX), adminId: admin.id, authorLabel: admin.email });
}

/** Retention: follow-ups and notes go once no registration of the address is left. */
export async function purgeOrphanFollowups(db: DB) {
  const rows = await db.execute(sql`
    with n as (
      delete from lead_notes x where not exists (select 1 from registrations r where r.tenant_id = x.tenant_id and r.email_normalized = x.email_normalized) returning 1
    ), f as (
      delete from lead_followups x where not exists (select 1 from registrations r where r.tenant_id = x.tenant_id and r.email_normalized = x.email_normalized) returning 1
    )
    select (select count(*)::int from n) notes, (select count(*)::int from f) followups
  `);
  return rows[0] as { notes: number; followups: number };
}
