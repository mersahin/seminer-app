import { createEvent } from "ics";

export type CalendarEvent = {
  uid: string;
  title: string;
  description: string;
  url: string;
  start: Date;
  durationMinutes: number;
  organizerName?: string;
  organizerEmail?: string;
};

export function buildIcs(e: CalendarEvent): string {
  const s = e.start;
  const { error, value } = createEvent({
    uid: e.uid,
    title: e.title,
    description: `${e.description}\n\n${e.url}`.trim(),
    url: e.url,
    location: e.url,
    start: [s.getUTCFullYear(), s.getUTCMonth() + 1, s.getUTCDate(), s.getUTCHours(), s.getUTCMinutes()],
    startInputType: "utc",
    startOutputType: "utc",
    duration: { minutes: e.durationMinutes },
    status: "CONFIRMED",
    method: "PUBLISH",
    productId: "seminer-app",
    organizer: e.organizerEmail ? { name: e.organizerName ?? e.organizerEmail, email: e.organizerEmail } : undefined,
    alarms: [
      { action: "display", description: e.title, trigger: { hours: 24, before: true } },
      { action: "display", description: e.title, trigger: { minutes: 15, before: true } },
    ],
  });
  if (error || !value) throw error ?? new Error("ICS generation failed");
  return value;
}

const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export function googleCalendarUrl(e: CalendarEvent): string {
  const end = new Date(e.start.getTime() + e.durationMinutes * 60_000);
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: e.title,
    dates: `${fmt(e.start)}/${fmt(end)}`,
    details: `${e.description}\n\n${e.url}`.trim(),
    location: e.url,
  });
  return `https://calendar.google.com/calendar/render?${p}`;
}

export function outlookCalendarUrl(e: CalendarEvent): string {
  const end = new Date(e.start.getTime() + e.durationMinutes * 60_000);
  const p = new URLSearchParams({
    path: "/calendar/action/compose",
    rru: "addevent",
    subject: e.title,
    startdt: e.start.toISOString(),
    enddt: end.toISOString(),
    body: `${e.description}\n\n${e.url}`.trim(),
    location: e.url,
  });
  return `https://outlook.live.com/calendar/0/deeplink/compose?${p}`;
}
