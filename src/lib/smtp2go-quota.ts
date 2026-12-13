import { sql } from "drizzle-orm";
import type { DB } from "@/db";
import { opsState } from "@/db/schema";
import { getEnv, type AppEnv } from "./env";

/**
 * SMTP2GO plan limits. Over the limit SMTP2GO rejects mail instead of queueing it, so we hand over
 * to Brevo just before. Limits come from (first wins):
 *   1. Admin > Ayarlar (stored in ops_state under SMTP2GO_LIMITS_KEY),
 *   2. env SMTP2GO_MONTHLY_LIMIT / SMTP2GO_DAILY_LIMIT,
 *   3. the paid Starter plan: 10,000 per month, no daily cap (0 = no limit).
 * (Free plan would be 1,000 / 200; the account was upgraded on 12 Dec 2026.)
 *
 * Usage is counted from our own email_messages: rows with a SMTP2GO email_id (Brevo ids look like
 * <…@smtp-relay.mailin.fr>). Windows are rolling (24 h, 30 days), which is a little stricter than
 * SMTP2GO's billing cycle. Admin test sends are not stored and so not counted.
 */
export type Smtp2goUsage = { day: number; month: number; dailyLimit: number; monthlyLimit: number };
export type Smtp2goLimits = { monthlyLimit: number; dailyLimit: number };

export const SMTP2GO_LIMITS_KEY = "config:smtp2go_limits";
export const SMTP2GO_DEFAULT_LIMITS: Smtp2goLimits = { monthlyLimit: 10000, dailyLimit: 0 };

const num = (v: unknown): number | undefined => {
  if (typeof v === "number" && Number.isInteger(v) && v >= 0) return v;
  if (typeof v === "string" && /^\d+$/.test(v)) return Number(v);
  return undefined;
};

/** Limits from env (or the defaults), optionally overridden by the admin setting. */
export function smtp2goLimits(env: AppEnv = getEnv(), saved?: Record<string, unknown> | null): Smtp2goLimits {
  return {
    monthlyLimit: num(saved?.monthlyLimit) ?? num(env.SMTP2GO_MONTHLY_LIMIT) ?? SMTP2GO_DEFAULT_LIMITS.monthlyLimit,
    dailyLimit: num(saved?.dailyLimit) ?? num(env.SMTP2GO_DAILY_LIMIT) ?? SMTP2GO_DEFAULT_LIMITS.dailyLimit,
  };
}

/** The admin-saved limits, if any (null = env/defaults apply). */
export async function savedSmtp2goLimits(db: DB): Promise<Smtp2goLimits | null> {
  const [r] = await db.select({ value: opsState.value }).from(opsState).where(sql`${opsState.key} = ${SMTP2GO_LIMITS_KEY}`).limit(1);
  if (!r) return null;
  const m = num(r.value.monthlyLimit);
  const d = num(r.value.dailyLimit);
  return m === undefined || d === undefined ? null : { monthlyLimit: m, dailyLimit: d };
}

export async function saveSmtp2goLimits(db: DB, limits: Smtp2goLimits) {
  const value = { ...limits };
  await db
    .insert(opsState)
    .values({ key: SMTP2GO_LIMITS_KEY, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: opsState.key, set: { value, updatedAt: new Date() } });
}

export async function smtp2goUsage(db: DB, now = new Date(), env: AppEnv = getEnv()): Promise<Smtp2goUsage> {
  const day = new Date(now.getTime() - 24 * 3600_000).toISOString();
  const month = new Date(now.getTime() - 30 * 24 * 3600_000).toISOString();
  // "day" and "month" are SQL keywords: as column labels they need AS, otherwise a syntax error.
  // The saved limits ride along in the same query (one round trip per send).
  const [r] = await db.execute<{ day: number; month: number; cfg: Record<string, unknown> | null }>(sql`
    select count(*) filter (where sent_at > ${day}::timestamptz)::int as day, count(*)::int as month,
      (select value from ops_state where key = ${SMTP2GO_LIMITS_KEY}) as cfg
    from email_messages
    where sent_at > ${month}::timestamptz and provider_message_id is not null and provider_message_id not like '<%'
  `);
  return { day: r?.day ?? 0, month: r?.month ?? 0, ...smtp2goLimits(env, r?.cfg ?? null) };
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
