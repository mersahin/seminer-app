import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { registrations, seminars } from "@/db/schema";
import type { CalendarEvent } from "./calendar";
import { personalLink } from "./email";

export async function getRegistrationByToken(token: string) {
  if (!/^[a-z0-9]{10,40}$/.test(token)) return null;
  const [row] = await getDb()
    .select({ registration: registrations, seminar: seminars })
    .from(registrations)
    .innerJoin(seminars, eq(seminars.id, registrations.seminarId))
    .where(eq(registrations.token, token))
    .limit(1);
  return row ?? null;
}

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
