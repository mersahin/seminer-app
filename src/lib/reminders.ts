/**
 * Reminder sequence before a seminar. A schedule is a list of steps ("X before the start"); the tenant has a
 * default schedule and each seminar can have its own. Each step has its own email template (same kind name).
 */
export type ReminderStep = {
  /** Email kind: built-in reminder_5d / reminder_3d / reminder_24h / reminder_1h, or reminder_x<id> for added steps. */
  kind: string;
  /** Due this many minutes before the seminar starts. */
  beforeMin: number;
};

export type ReminderRule = ReminderStep & {
  /** Still sent up to this many minutes after it became due (cron gaps, late deploys); later it is skipped. */
  graceMin: number;
  /** Only for registrants who signed up at least this long before it was due (the confirmation covers the rest). */
  minLeadMin: number;
  label: string;
};

const H = 60;
const D = 24 * H;

export const BUILTIN_STEPS: ReminderStep[] = [
  { kind: "reminder_5d", beforeMin: 5 * D },
  { kind: "reminder_3d", beforeMin: 3 * D },
  { kind: "reminder_24h", beforeMin: 1 * D },
  { kind: "reminder_1h", beforeMin: 1 * H },
];
export const BUILTIN_REMINDER_KINDS = BUILTIN_STEPS.map((s) => s.kind);
export const MAX_STEPS = 10;
/** Longest lead time a step may have (30 days). */
export const MAX_BEFORE_MIN = 30 * D;

export const CUSTOM_KIND_RE = /^reminder_x[a-z0-9]{4,12}$/;
export function isReminderStepKind(kind: string): boolean {
  return BUILTIN_REMINDER_KINDS.includes(kind) || CUSTOM_KIND_RE.test(kind);
}

/** "5 gün önce", "3 saat önce", "1 gün 6 saat önce", "30 dk önce" */
export function beforeLabel(min: number, locale = "tr"): string {
  const de = locale === "de";
  const d = Math.floor(min / D);
  const h = Math.floor((min % D) / H);
  const m = min % H;
  const parts = [d ? `${d} ${de ? (d === 1 ? "Tag" : "Tage") : "gün"}` : "", h ? `${h} ${de ? "Std." : "saat"}` : "", m ? `${m} ${de ? "Min." : "dk"}` : ""].filter(Boolean);
  return de ? `${parts.join(" ") || "0 Min."} vorher` : `${parts.join(" ") || "0 dk"} önce`;
}

/** Grace and minimum lead scale with the step: 1 h -> 40/60 min, 1 day -> 6 h, 3+ days -> 12 h (the old fixed values). */
export function toRule(step: ReminderStep): ReminderRule {
  const q = Math.round(step.beforeMin / 4);
  return {
    ...step,
    graceMin: Math.min(12 * H, Math.max(40, q)),
    minLeadMin: Math.min(12 * H, Math.max(60, q)),
    label: beforeLabel(step.beforeMin),
  };
}

/** Clean, sorted (earliest first), de-duplicated steps; invalid input falls back to nothing rather than throwing. */
export function normalizeSteps(raw: unknown): ReminderStep[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ReminderStep[] = [];
  for (const x of raw) {
    const kind = typeof x?.kind === "string" ? x.kind : "";
    const before = Math.round(Number(x?.beforeMin));
    if (!isReminderStepKind(kind) || seen.has(kind) || !Number.isFinite(before) || before < 5 || before > MAX_BEFORE_MIN) continue;
    seen.add(kind);
    out.push({ kind, beforeMin: before });
  }
  return out.sort((a, b) => b.beforeMin - a.beforeMin).slice(0, MAX_STEPS);
}

/** Seminar's own schedule, else the tenant default, else the built-in 5d / 3d / 1d / 1h. */
export function effectiveSteps(tenantSteps: ReminderStep[] | null | undefined, seminarSteps?: ReminderStep[] | null): ReminderStep[] {
  if (seminarSteps) return normalizeSteps(seminarSteps);
  if (tenantSteps) return normalizeSteps(tenantSteps);
  return BUILTIN_STEPS;
}

/** Is `rule` due for a seminar starting at `startsAt`, for someone who registered at `registeredAt`? */
export function reminderDue(rule: ReminderRule, startsAt: Date, registeredAt: Date, now: Date = new Date()): boolean {
  const dueAt = startsAt.getTime() - rule.beforeMin * 60_000;
  const t = now.getTime();
  return t >= dueAt && t < dueAt + rule.graceMin * 60_000 && registeredAt.getTime() <= dueAt - rule.minLeadMin * 60_000;
}

/** When each reminder goes out for a seminar (for the admin overview). */
export function reminderSchedule(startsAt: Date, steps: ReminderStep[] = BUILTIN_STEPS) {
  return steps.map(toRule).map((r) => ({ ...r, at: new Date(startsAt.getTime() - r.beforeMin * 60_000) }));
}

/** Backwards-compatible view of the built-in sequence. */
export const REMINDERS: ReminderRule[] = BUILTIN_STEPS.map(toRule);
