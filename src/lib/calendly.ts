/**
 * Calendly integration: knowing whether a registrant actually booked an appointment, not only that
 * they clicked the booking link.
 *
 * 1. When we redirect a registrant to a calendly.com booking page we add utm_content=<registration id>
 *    (plus utm_source/utm_medium). Calendly copies UTM parameters of the booking page URL into the
 *    invitee's `tracking` object.
 * 2. Calendly sends invitee.created / invitee.canceled to /api/calendly/webhook, signed with the
 *    subscription's signing key. We match the invitee by tracking.utm_content (exact), or by e-mail
 *    (most recent registration with that address) when the booking was made without our link.
 *
 * Only the registration id travels to Calendly (no name or e-mail is added to the URL).
 * Pure functions, tested in tests/calendly.test.ts.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isCalendlyUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "calendly.com" || host.endsWith(".calendly.com");
  } catch {
    return false;
  }
}

/** Adds our tracking parameters to a Calendly booking link; any other link is returned unchanged. */
export function tagBookingUrl(url: string, registrationId: string | null | undefined): string {
  if (!registrationId || !isCalendlyUrl(url)) return url;
  const u = new URL(url);
  // Respect a campaign the admin put into the link themselves; utm_content is ours.
  if (!u.searchParams.has("utm_source")) u.searchParams.set("utm_source", "seminer");
  if (!u.searchParams.has("utm_medium")) u.searchParams.set("utm_medium", "seminer-link");
  u.searchParams.set("utm_content", registrationId);
  return u.toString();
}

export type CalendlyBooking = {
  kind: "booked" | "canceled";
  email: string | null;
  /** Our registration id from utm_content, when the booking came through our link. */
  registrationId: string | null;
  /** Appointment start. */
  startsAt: Date | null;
  /** canceled because the invitee rescheduled: a new invitee.created follows, so this is not a real cancel. */
  rescheduled: boolean;
};

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" ? (v as Json) : {});
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Reads the parts of a Calendly webhook body we use; null for events we ignore. */
export function parseCalendlyEvent(body: unknown): CalendlyBooking | null {
  const b = obj(body);
  const event = str(b.event);
  if (event !== "invitee.created" && event !== "invitee.canceled") return null;
  const p = obj(b.payload);
  const tracking = obj(p.tracking);
  const content = str(tracking.utm_content);
  const start = str(obj(p.scheduled_event).start_time);
  const startsAt = start ? new Date(start) : null;
  return {
    kind: event === "invitee.created" ? "booked" : "canceled",
    email: str(p.email)?.toLowerCase() ?? null,
    registrationId: content && UUID.test(content) ? content.toLowerCase() : null,
    startsAt: startsAt && !Number.isNaN(startsAt.getTime()) ? startsAt : null,
    rescheduled: p.rescheduled === true,
  };
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/**
 * Verifies the Calendly-Webhook-Signature header: "t=<unix seconds>,v1=<hex HMAC-SHA256 of `${t}.${rawBody}`>".
 * Rejects signatures older than `toleranceSec` (replay protection).
 */
export async function verifyCalendlySignature(rawBody: string, header: string | null, signingKey: string, nowMs = Date.now(), toleranceSec = 180): Promise<boolean> {
  if (!header || !signingKey) return false;
  const parts = Object.fromEntries(
    header.split(",").map((kv) => {
      const i = kv.indexOf("=");
      return [kv.slice(0, i).trim(), kv.slice(i + 1).trim()];
    }),
  );
  const t = Number(parts.t);
  const sig = parts.v1;
  if (!Number.isFinite(t) || !sig) return false;
  if (Math.abs(nowMs / 1000 - t) > toleranceSec) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(signingKey), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = hex(await crypto.subtle.sign("HMAC", key, enc.encode(`${parts.t}.${rawBody}`)));
  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}
