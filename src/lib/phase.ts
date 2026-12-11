export type Phase = "before" | "live" | "booking" | "ended";

export type PhaseTiming = {
  startsAt: Date;
  durationMinutes: number;
  meetingOpensBeforeMin: number;
  bookingSwitchAfterMin: number;
  /** After the seminar ends, links keep going to the booking link this many minutes (0 = no extra window). */
  bookingKeepMinutes?: number | null;
};

const MIN = 60_000;

export function phaseBoundaries(s: PhaseTiming) {
  const start = s.startsAt.getTime();
  const openAt = start - s.meetingOpensBeforeMin * MIN;
  const bookingAt = start + s.bookingSwitchAfterMin * MIN;
  const endAt = Math.max(start + s.durationMinutes * MIN, bookingAt);
  const afterAt = endAt + Math.max(0, s.bookingKeepMinutes ?? 0) * MIN;
  return { openAt: new Date(openAt), bookingAt: new Date(bookingAt), endAt: new Date(endAt), afterAt: new Date(afterAt) };
}

/**
 * before  : registration form / info page
 * live    : X min before start until the booking switch -> meeting
 * booking : from ~45th minute until seminar end + bookingKeepMinutes -> consultant booking link
 * ended   : after that -> WhatsApp channel (if set), else next seminar (shared links) or booking
 */
export function getPhase(s: PhaseTiming, now: Date = new Date()): Phase {
  const { openAt, bookingAt, afterAt } = phaseBoundaries(s);
  const t = now.getTime();
  if (t < openAt.getTime()) return "before";
  if (t < bookingAt.getTime()) return "live";
  if (t < afterAt.getTime()) return "booking";
  return "ended";
}

export type LinkType = "default" | "consultant" | "personal";

export type LinkDecision =
  | { action: "form" }
  | { action: "info" }
  | { action: "meeting" }
  | { action: "quick_form" }
  | { action: "booking" }
  /** Booking window over: WhatsApp channel, else next seminar (shared links only), else booking. */
  | { action: "after" };

/** Pure routing table for every link type and phase. */
export function decideLink(linkType: LinkType, phase: Phase, opts: { registered: boolean }): LinkDecision {
  if (linkType === "personal") {
    if (phase === "before") return { action: "info" };
    if (phase === "live") return { action: "meeting" };
    if (phase === "booking") return { action: "booking" };
    return { action: "after" };
  }
  switch (phase) {
    case "before":
      return { action: "form" };
    case "live":
      return opts.registered ? { action: "meeting" } : { action: "quick_form" };
    case "booking":
      return { action: "booking" };
    case "ended":
      return { action: "after" };
  }
}
