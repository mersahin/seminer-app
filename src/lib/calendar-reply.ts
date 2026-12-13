import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { registrations, seminars } from "@/db/schema";
import { audit } from "./audit";

export type CalendarAnswer = "declined" | "accepted" | "tentative";
export type CalendarReply = { answer: CalendarAnswer; uid: string | null };

/** Unfold RFC 5545 lines (a line starting with a space continues the previous one). */
const unfold = (s: string) => s.replace(/\r?\n[ \t]/g, "");

const PARTSTAT: Record<string, CalendarAnswer> = { DECLINED: "declined", ACCEPTED: "accepted", TENTATIVE: "tentative" };

/** Answer in an ICS METHOD:REPLY body (PARTSTAT of the attendee line) and the event UID. */
export function parseIcsReply(ics: string): CalendarReply | null {
  const text = unfold(ics);
  if (!/^METHOD:REPLY\s*$/im.test(text)) return null;
  const ps = /^ATTENDEE[^:\r\n]*;PARTSTAT=([A-Z-]+)/im.exec(text)?.[1]?.toUpperCase();
  const answer = ps ? PARTSTAT[ps] : undefined;
  if (!answer) return null;
  const uid = /^UID:(.+)$/im.exec(text)?.[1]?.trim() || null;
  return { answer, uid };
}

/**
 * Subject prefixes calendar apps put on their automatic answers (Outlook, Gmail, Apple; de/en/tr/fr/nl/es/it).
 * Fallback when the ICS part is missing or unreadable.
 */
const SUBJECT: [RegExp, CalendarAnswer][] = [
  [/^(abgesagt|abgelehnt|declined|reddedildi|reddedilen|kabul edilmedi|refusé|geweigerd|afgewezen|rechazado|rifiutato)\s*:/i, "declined"],
  [/^(zugesagt|angenommen|accepted|kabul edildi|kabul edilen|accepté|geaccepteerd|aceptado|accettato)\s*:/i, "accepted"],
  [/^(mit vorbehalt angenommen|vorläufig angenommen|mit vorbehalt|tentative|tentatively accepted|belki|provisoirement accepté|voorlopig geaccepteerd|aceptado provisionalmente)\s*:/i, "tentative"],
];

export function subjectAnswer(subject: string | null | undefined): CalendarAnswer | null {
  const s = (subject ?? "").trim();
  for (const [re, a] of SUBJECT) if (re.test(s)) return a;
  return null;
}

type Part = { mimeType?: string; method?: string; filename?: string | null; content: ArrayBuffer | Uint8Array | string };

/** Calendar answer of an incoming mail: the ICS part first, the subject prefix as fallback. */
export function calendarReplyOf(m: { subject?: string; attachments?: Part[] }): CalendarReply | null {
  for (const a of m.attachments ?? []) {
    const isIcs = /calendar/i.test(a.mimeType ?? "") || /\.ics$/i.test(a.filename ?? "") || a.method;
    if (!isIcs) continue;
    try {
      const text = typeof a.content === "string" ? a.content : new TextDecoder().decode(a.content);
      const r = parseIcsReply(text);
      if (r) return r;
    } catch {
      /* unreadable part: fall through */
    }
  }
  const answer = subjectAnswer(m.subject);
  return answer ? { answer, uid: null } : null;
}

/** "<registration uuid>@seminer-app" (lib/email.ts builds the invite UID like this) -> registration id. */
export function registrationIdFromUid(uid: string | null): string | null {
  const m = uid ? /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})@seminer-app$/i.exec(uid.trim()) : null;
  return m ? m[1].toLowerCase() : null;
}

/**
 * Apply a calendar answer to the registration it belongs to. Declined -> registration cancelled
 * (reversible; reminders stop). Accepted / tentative later -> a calendar cancellation is undone.
 * Match: the invite UID; without one, the sender's only registration for a seminar that has not
 * started yet. Admin cancellations are never undone automatically.
 */
export async function applyCalendarReply(db: DB, tenantId: string, fromEmail: string, reply: CalendarReply, now = new Date()): Promise<{ registrationId: string; changed: boolean } | null> {
  const email = fromEmail.trim().toLowerCase();
  let regId = registrationIdFromUid(reply.uid);
  let row: { id: string; cancelledAt: Date | null; cancelSource: string | null; seminarId: string } | undefined;
  const cols = { id: registrations.id, cancelledAt: registrations.cancelledAt, cancelSource: registrations.cancelSource, seminarId: registrations.seminarId };
  if (regId) {
    [row] = await db
      .select(cols)
      .from(registrations)
      .where(and(eq(registrations.id, regId), eq(registrations.tenantId, tenantId), eq(registrations.emailNormalized, email)))
      .limit(1);
  }
  if (!row) {
    const rows = await db
      .select(cols)
      .from(registrations)
      .innerJoin(seminars, eq(seminars.id, registrations.seminarId))
      .where(and(eq(registrations.tenantId, tenantId), eq(registrations.emailNormalized, email), gt(seminars.startsAt, now), sql`${seminars.status} <> 'deleted'`))
      .limit(2);
    if (rows.length !== 1) return null; // none, or several upcoming seminars: an admin decides
    row = rows[0];
  }
  regId = row.id;
  if (reply.answer === "declined") {
    if (row.cancelledAt) return { registrationId: regId, changed: false };
    await db
      .update(registrations)
      .set({ cancelledAt: now, cancelSource: "calendar" })
      .where(and(eq(registrations.id, regId), isNull(registrations.cancelledAt)));
    await audit({ actor: { type: "system", tenantId }, action: "registration.cancel", entityType: "registration", entityId: regId, details: { source: "calendar", seminarId: row.seminarId } });
    return { registrationId: regId, changed: true };
  }
  if (row.cancelledAt && row.cancelSource === "calendar") {
    await db.update(registrations).set({ cancelledAt: null, cancelSource: null }).where(eq(registrations.id, regId));
    await audit({ actor: { type: "system", tenantId }, action: "registration.restore", entityType: "registration", entityId: regId, details: { source: "calendar", answer: reply.answer, seminarId: row.seminarId } });
    return { registrationId: regId, changed: true };
  }
  return { registrationId: regId, changed: false };
}
