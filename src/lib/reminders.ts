import type { EmailKind } from "./email";

export type ReminderRule = {
  kind: Extract<EmailKind, `reminder_${string}`>;
  /** Due this many minutes before the seminar starts. */
  beforeMin: number;
  /** Still sent up to this many minutes after it became due (cron gaps, late deploys); later it is skipped. */
  graceMin: number;
  /** Only for registrants who signed up at least this long before it was due (the confirmation covers the rest). */
  minLeadMin: number;
  label: string;
};

const H = 60;
const D = 24 * H;

/** Email sequence after the confirmation: 5 days, 3 days, 1 day and 1 hour before the start. */
export const REMINDERS: ReminderRule[] = [
  { kind: "reminder_5d", beforeMin: 5 * D, graceMin: 12 * H, minLeadMin: 12 * H, label: "5 gün önce" },
  { kind: "reminder_3d", beforeMin: 3 * D, graceMin: 12 * H, minLeadMin: 12 * H, label: "3 gün önce" },
  { kind: "reminder_24h", beforeMin: 1 * D, graceMin: 6 * H, minLeadMin: 6 * H, label: "1 gün önce" },
  { kind: "reminder_1h", beforeMin: 1 * H, graceMin: 40, minLeadMin: 60, label: "1 saat önce" },
];

/** Is `rule` due for a seminar starting at `startsAt`, for someone who registered at `registeredAt`? */
export function reminderDue(rule: ReminderRule, startsAt: Date, registeredAt: Date, now: Date = new Date()): boolean {
  const dueAt = startsAt.getTime() - rule.beforeMin * 60_000;
  const t = now.getTime();
  return t >= dueAt && t < dueAt + rule.graceMin * 60_000 && registeredAt.getTime() <= dueAt - rule.minLeadMin * 60_000;
}

/** When each reminder goes out for a seminar (for the admin overview). */
export function reminderSchedule(startsAt: Date) {
  return REMINDERS.map((r) => ({ ...r, at: new Date(startsAt.getTime() - r.beforeMin * 60_000) }));
}
