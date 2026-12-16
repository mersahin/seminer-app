import { and, eq, ne, sql } from "drizzle-orm";
import { cache } from "react";
import { getDb, type DB } from "@/db";
import { consultants, registrations, seminars } from "@/db/schema";
import { getEnv } from "./env";
import { personalCode } from "./tokens";

/**
 * Invite chain: every registrant gets a short invite link /d/{code} to forward to friends.
 * Someone registering through it is attributed to the consultant who brought the inviter
 * (consultant link or admin assignment), and remembers the inviter (multi-level: Ali → Mehmet → Hasan → …).
 * Pool registrants have no inviting consultant, so their invitees go through the pool as before.
 */

export function inviteLink(code: string) {
  return `${getEnv().APP_URL}/d/${code}`;
}

export function isInviteCode(code: string) {
  return /^[a-z0-9]{5,20}$/.test(code);
}

type Reg = typeof registrations.$inferSelect;

/** Consultant an invitee inherits from the inviter: only when the inviter was brought by an active consultant. */
export function inheritsConsultant(inviter: Pick<Reg, "source" | "consultantId">, consultant: { active: boolean; deletedAt: Date | null } | null | undefined): boolean {
  return inviter.source !== "pool" && !!inviter.consultantId && !!consultant && consultant.active && !consultant.deletedAt;
}

export type Invite = {
  inviter: Reg;
  seminar: typeof seminars.$inferSelect;
  /** Consultant the invitee will belong to (null = pool). */
  consultant: typeof consultants.$inferSelect | null;
};

/** Looks up an invite code (cached per request: page + metadata). */
export const getInviteByCode = cache(async (code: string): Promise<Invite | null> => loadInvite(getDb(), code));

export async function loadInvite(db: DB, code: string): Promise<Invite | null> {
  const c = code.trim().toLowerCase();
  if (!isInviteCode(c)) return null;
  const [row] = await db
    .select({ inviter: registrations, seminar: seminars, consultant: consultants })
    .from(registrations)
    .innerJoin(seminars, eq(seminars.id, registrations.seminarId))
    .leftJoin(consultants, eq(consultants.id, registrations.consultantId))
    .where(and(eq(registrations.inviteCode, c), ne(seminars.status, "deleted")))
    .limit(1);
  if (!row) return null;
  return { inviter: row.inviter, seminar: row.seminar, consultant: inheritsConsultant(row.inviter, row.consultant) ? row.consultant : null };
}

/** Invite code of a registration, created on first use for rows inserted without one. */
export async function ensureInviteCode(db: DB, r: Pick<Reg, "id" | "inviteCode">): Promise<string> {
  if (r.inviteCode) return r.inviteCode;
  for (let i = 0; i < 6; i++) {
    const code = personalCode();
    try {
      const [row] = await db
        .update(registrations)
        .set({ inviteCode: sql`coalesce(${registrations.inviteCode}, ${code})` })
        .where(eq(registrations.id, r.id))
        .returning({ code: registrations.inviteCode });
      if (row?.code) return row.code;
    } catch (e) {
      if (i === 5) throw e;
    }
  }
  throw new Error("invite code");
}
