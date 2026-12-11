import type { seminars } from "@/db/schema";

/**
 * Everything on a public seminar page that depends on the seminar's timing or meeting link.
 * Open pages poll it (/api/live) and reload when it changes, so an admin edit (new start time,
 * meeting link added, status) reaches every open countdown at once (DMN 11 Dec).
 */
export function seminarVersion(s: typeof seminars.$inferSelect): string {
  return [
    s.startsAt.getTime(),
    s.durationMinutes,
    s.meetingOpensBeforeMin,
    s.bookingSwitchAfterMin,
    s.meetingUrl ? 1 : 0,
    s.status,
    s.timezone,
    s.title,
  ].join("|");
}
