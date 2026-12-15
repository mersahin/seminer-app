/**
 * 2FA checks against the database: TOTP code or one-time recovery code, replay protection,
 * and a lock after repeated wrong codes. Used by the login step and by the settings page.
 */
import { eq } from "drizzle-orm";
import type { DB } from "@/db";
import { adminUsers } from "@/db/schema";
import { hashRecoveryCode, isRecoveryCodeShape, verifyTotp } from "./totp";

export const MAX_FAILED = 5;
export const LOCK_MINUTES = 15;

type AdminUser = typeof adminUsers.$inferSelect;

export type SecondFactorResult =
  | { ok: true; method: "totp" | "recovery"; recoveryLeft: number }
  | { ok: false; reason: "locked" | "wrong" | "not_enabled"; lockedUntil?: Date };

/**
 * Checks `code` for a user with 2FA on. A correct TOTP code moves totp_last_step forward;
 * a correct recovery code is removed. Wrong codes count up; the 5th locks 2FA checks for 15 minutes.
 */
export async function checkSecondFactor(db: DB, user: AdminUser, code: string, now = new Date()): Promise<SecondFactorResult> {
  if (!user.totpEnabledAt || !user.totpSecret) return { ok: false, reason: "not_enabled" };
  if (user.totpLockedUntil && user.totpLockedUntil > now) return { ok: false, reason: "locked", lockedUntil: user.totpLockedUntil };

  const hashes = user.totpRecoveryHashes ?? [];
  if (isRecoveryCodeShape(code)) {
    const h = await hashRecoveryCode(code);
    if (hashes.includes(h)) {
      const left = hashes.filter((x) => x !== h);
      await db.update(adminUsers).set({ totpRecoveryHashes: left, totpFailedCount: 0, totpLockedUntil: null }).where(eq(adminUsers.id, user.id));
      return { ok: true, method: "recovery", recoveryLeft: left.length };
    }
  } else {
    const step = await verifyTotp(user.totpSecret, code, now.getTime(), user.totpLastStep);
    if (step != null) {
      await db.update(adminUsers).set({ totpLastStep: step, totpFailedCount: 0, totpLockedUntil: null }).where(eq(adminUsers.id, user.id));
      return { ok: true, method: "totp", recoveryLeft: hashes.length };
    }
  }

  const failed = user.totpFailedCount + 1;
  const lock = failed >= MAX_FAILED ? new Date(now.getTime() + LOCK_MINUTES * 60_000) : null;
  await db
    .update(adminUsers)
    .set({ totpFailedCount: lock ? 0 : failed, totpLockedUntil: lock })
    .where(eq(adminUsers.id, user.id));
  return lock ? { ok: false, reason: "locked", lockedUntil: lock } : { ok: false, reason: "wrong" };
}

export const recoveryHashes = (codes: string[]) => Promise.all(codes.map(hashRecoveryCode));

/** Turns 2FA fully off (used when the user disables it or a superadmin resets it). */
export const TWO_FACTOR_OFF = {
  totpSecret: null,
  totpEnabledAt: null,
  totpRecoveryHashes: null,
  totpLastStep: null,
  totpFailedCount: 0,
  totpLockedUntil: null,
} as const;
