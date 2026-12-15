export function formatInZone(date: Date, timeZone: string, locale = "tr"): string {
  const loc = locale === "de" ? "de-DE" : "tr-TR";
  return new Intl.DateTimeFormat(loc, {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function zoneLabel(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" }).formatToParts(date);
  return parts.find((p) => p.type === "timeZoneName")?.value ?? timeZone;
}

export function isValidTimeZone(tz: string | null | undefined): tz is string {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Same wall-clock offset at that instant? Then there is no need to show a second time. */
export function sameOffset(date: Date, a: string, b: string): boolean {
  const f = (tz: string) =>
    new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", day: "2-digit" }).format(date);
  return f(a) === f(b);
}

/**
 * Converts a wall-clock time in a zone ("2026-12-21T20:00" in Europe/Berlin) to a UTC Date.
 * Used by the admin form so admins always enter German time.
 */
export function zonedLocalToUtc(local: string, timeZone: string): Date {
  const [d, t] = local.split("T");
  const [y, m, day] = d.split("-").map(Number);
  const [hh, mm] = (t ?? "00:00").split(":").map(Number);
  const guess = Date.UTC(y, m - 1, day, hh, mm);
  // offset of the zone at the guessed instant
  const offset = (instant: number) => {
    const p = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).formatToParts(new Date(instant));
    const g = (type: string) => Number(p.find((x) => x.type === type)?.value);
    return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute")) - instant;
  };
  let ts = guess - offset(guess);
  ts = guess - offset(ts); // second pass handles DST edges
  return new Date(ts);
}

/** Inverse of zonedLocalToUtc for <input type="datetime-local"> values. */
export function utcToZonedLocal(date: Date, timeZone: string): string {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(date);
  const g = (type: string) => p.find((x) => x.type === type)?.value;
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
}

export function hoursAgo(h: number): Date {
  return new Date(Date.now() - h * 3_600_000);
}

export function nowMs(): number {
  return Date.now();
}

/** The day after `date` (in `timeZone`) at wall-clock "HH:MM" in that zone, as a UTC Date. */
export function nextDayAtInZone(date: Date, hhmm: string, timeZone: string): Date {
  const [d] = utcToZonedLocal(date, timeZone).split("T");
  const [y, m, day] = d.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, day + 1));
  const ymd = next.toISOString().slice(0, 10);
  return zonedLocalToUtc(`${ymd}T${hhmm}`, timeZone);
}
