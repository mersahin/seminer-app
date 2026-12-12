import { and, eq, ne } from "drizzle-orm";
import { cache } from "react";
import { getDb } from "@/db";
import { registrations, seminars } from "@/db/schema";
import type { CalendarEvent } from "./calendar";
import { personalLink } from "./email";

/** Cached per request (page + metadata + share image). */
export const getRegistrationByToken = cache(async (token: string) => {
  if (!/^[a-z0-9]{5,40}$/.test(token)) return null;
  const [row] = await getDb()
    .select({ registration: registrations, seminar: seminars })
    .from(registrations)
    .innerJoin(seminars, eq(seminars.id, registrations.seminarId))
    .where(and(eq(registrations.token, token), ne(seminars.status, "deleted")))
    .limit(1);
  return row ?? null;
});

export function calendarEventFor(
  r: typeof registrations.$inferSelect,
  s: typeof seminars.$inferSelect,
): CalendarEvent {
  return {
    uid: `${r.id}@seminer-app`,
    title: s.title,
    description: s.description,
    url: personalLink(r.token),
    start: s.startsAt,
    durationMinutes: s.durationMinutes,
  };
}
