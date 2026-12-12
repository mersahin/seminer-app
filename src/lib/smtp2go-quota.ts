import { sql } from "drizzle-orm";
import type { DB } from "@/db";
import { getEnv, type AppEnv } from "./env";

/**
 * SMTP2GO plan limits. Free plan: 1,000 emails per month and 200 per day; over the limit SMTP2GO
 * rejects mail instead of queueing it. Set SMTP2GO_MONTHLY_LIMIT / SMTP2GO_DAILY_LIMIT after an
 * upgrade (Starter: 10000 and 0 = no daily cap).
 *
 * Usage is counted from our own email_messages: rows with a SMTP2GO email_id (Brevo ids look like
 * <…@smtp-relay.mailin.fr>). Windows are rolling (24 h, 30 days), which is a little stricter than
 * SMTP2GO's billing cycle. Admin test sends are not stored and so not counted.
 */
export type Smtp2goUsage = { day: number; month: number; dailyLimit: number; monthlyLimit: number };

export function smtp2goLimits(env: AppEnv = getEnv()) {
  const n = (v: string | undefined, d: number) => (v !== undefined && /^\d+$/.test(v) ? Number(v) : d);
  return { monthlyLimit: n(env.SMTP2GO_MONTHLY_LIMIT, 1000), dailyLimit: n(env.SMTP2GO_DAILY_LIMIT, 200) };
}

export async function smtp2goUsage(db: DB, now = new Date(), env: AppEnv = getEnv()): Promise<Smtp2goUsage> {
  const day = new Date(now.getTime() - 24 * 3600_000).toISOString();
  const month = new Date(now.getTime() - 30 * 24 * 3600_000).toISOString();
  // "day" and "month" are SQL keywords: as column labels they need AS, otherwise a syntax error.
  const [r] = await db.execute<{ day: number; month: number }>(sql`
    select count(*) filter (where sent_at > ${day}::timestamptz)::int as day, count(*)::int as month
    from email_messages
    where sent_at > ${month}::timestamptz and provider_message_id is not null and provider_message_id not like '<%'
  `);
  return { day: r?.day ?? 0, month: r?.month ?? 0, ...smtp2goLimits(env) };
}

/** Leave a small margin so the last messages before the cap do not bounce. */
const MARGIN = 5;

export function smtp2goHasRoom(u: Smtp2goUsage): boolean {
  if (u.monthlyLimit > 0 && u.month >= u.monthlyLimit - MARGIN) return false;
  if (u.dailyLimit > 0 && u.day >= u.dailyLimit - MARGIN) return false;
  return true;
}

/** Highest share of a limit used, 0..1+ (for the 80 % warning). */
export function smtp2goShare(u: Smtp2goUsage): number {
  return Math.max(u.monthlyLimit > 0 ? u.month / u.monthlyLimit : 0, u.dailyLimit > 0 ? u.day / u.dailyLimit : 0);
}
