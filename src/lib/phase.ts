export type Phase = "before" | "live" | "booking" | "ended";

export type PhaseTiming = {
  startsAt: Date;
  durationMinutes: number;
  meetingOpensBeforeMin: number;
  bookingSwitchAfterMin: number;
};

const MIN = 60_000;

export function phaseBoundaries(s: PhaseTiming) {
  const start = s.startsAt.getTime();
  const openAt = start - s.meetingOpensBeforeMin * MIN;
  const bookingAt = start + s.bookingSwitchAfterMin * MIN;
  const endAt = Math.max(start + s.durationMinutes * MIN, bookingAt);
  return { openAt: new Date(openAt), bookingAt: new Date(bookingAt), endAt: new Date(endAt) };
}

/**
 * before  : registration form / info page
 * live    : X min before start until the booking switch -> meeting
 * booking : from ~45th minute until seminar end -> consultant booking link
 * ended   : after the seminar -> next seminar (referral links) or booking
 */
export function getPhase(s: PhaseTiming, now: Date = new Date()): Phase {
  const { openAt, bookingAt, endAt } = phaseBoundaries(s);
  const t = now.getTime();
  if (t < openAt.getTime()) return "before";
  if (t < bookingAt.getTime()) return "live";
  if (t < endAt.getTime()) return "booking";
  return "ended";
}

export type LinkType = "default" | "consultant" | "personal";

export type LinkDecision =
  | { action: "form" }
  | { action: "info" }
  | { action: "meeting" }
  | { action: "quick_form" }
  | { action: "booking" }
  | { action: "next_seminar" };

/** Pure routing table for every link type and phase. */
export function decideLink(linkType: LinkType, phase: Phase, opts: { registered: boolean }): LinkDecision {
  if (linkType === "personal") {
    if (phase === "before") return { action: "info" };
    if (phase === "live") return { action: "meeting" };
    return { action: "booking" };
  }
  switch (phase) {
    case "before":
      return { action: "form" };
    case "live":
      return opts.registered ? { action: "meeting" } : { action: "quick_form" };
    case "booking":
      return { action: "booking" };
    case "ended":
      return { action: "next_seminar" };
  }
}
