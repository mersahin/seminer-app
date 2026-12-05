"use client";

import { useTimeZone } from "@/lib/useTimeZone";

const fmt = (iso: string, zone: string, locale: string) =>
  new Intl.DateTimeFormat(locale === "de" ? "de-DE" : "tr-TR", {
    timeZone: zone,
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));

/** Shows the seminar time in the viewer's own zone when it differs from the seminar zone. */
export function LocalTime({ iso, seminarZone, locale, label }: { iso: string; seminarZone: string; locale: string; label: string }) {
  const tz = useTimeZone();
  if (!tz) return null;
  let local: string, base: string;
  try {
    local = fmt(iso, tz, locale);
    base = fmt(iso, seminarZone, locale);
  } catch {
    return null;
  }
  if (local === base) return null;
  return (
    <p className="text-sm text-zinc-600">
      {label}: <span className="font-medium text-zinc-800">{local} ({tz})</span>
    </p>
  );
}
