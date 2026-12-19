import { describe, expect, it } from "vitest";
import { isCalendlyUrl, parseCalendlyEvent, tagBookingUrl, verifyCalendlySignature } from "../src/lib/calendly";

const ID = "6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f";

describe("tagBookingUrl", () => {
  it("adds our UTM parameters to Calendly links only", () => {
    const u = new URL(tagBookingUrl("https://calendly.com/ayse/30dk", ID));
    expect(u.searchParams.get("utm_content")).toBe(ID);
    expect(u.searchParams.get("utm_source")).toBe("seminer");
    expect(tagBookingUrl("https://wa.me/49170", ID)).toBe("https://wa.me/49170");
    expect(tagBookingUrl("https://calendly.com/ayse", null)).toBe("https://calendly.com/ayse");
  });
  it("keeps an admin's own utm_source and existing query", () => {
    const u = new URL(tagBookingUrl("https://calendly.com/ayse/30dk?month=2026-12&utm_source=ig", ID));
    expect(u.searchParams.get("month")).toBe("2026-12");
    expect(u.searchParams.get("utm_source")).toBe("ig");
    expect(u.searchParams.get("utm_content")).toBe(ID);
  });
  it("recognises calendly hosts", () => {
    expect(isCalendlyUrl("https://www.calendly.com/x")).toBe(true);
    expect(isCalendlyUrl("https://notcalendly.com/x")).toBe(false);
    expect(isCalendlyUrl("nonsense")).toBe(false);
  });
});

describe("parseCalendlyEvent", () => {
  const body = (event: string, payload: object) => ({ event, payload });
  it("reads a booking with our utm_content", () => {
    expect(parseCalendlyEvent(body("invitee.created", { email: "A@B.de", tracking: { utm_content: ID.toUpperCase() }, scheduled_event: { start_time: "2026-12-21T09:00:00.000000Z" } }))).toEqual({
      kind: "booked",
      email: "a@b.de",
      registrationId: ID,
      startsAt: new Date("2026-12-21T09:00:00Z"),
      rescheduled: false,
    });
  });
  it("ignores a foreign utm_content and other events", () => {
    expect(parseCalendlyEvent(body("invitee.created", { email: "a@b.de", tracking: { utm_content: "newsletter" } }))?.registrationId).toBeNull();
    expect(parseCalendlyEvent(body("routing_form_submission.created", {}))).toBeNull();
    expect(parseCalendlyEvent(null)).toBeNull();
  });
  it("marks a reschedule cancel", () => {
    expect(parseCalendlyEvent(body("invitee.canceled", { email: "a@b.de", rescheduled: true }))).toMatchObject({ kind: "canceled", rescheduled: true });
  });
});

describe("verifyCalendlySignature", () => {
  const key = "test-signing-key";
  const sign = async (t: number, raw: string) => {
    const enc = new TextEncoder();
    const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const sig = [...new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(`${t}.${raw}`)))].map((b) => b.toString(16).padStart(2, "0")).join("");
    return `t=${t},v1=${sig}`;
  };
  const now = 1_800_000_000_000;
  it("accepts a fresh valid signature", async () => {
    const raw = '{"event":"invitee.created"}';
    expect(await verifyCalendlySignature(raw, await sign(now / 1000, raw), key, now)).toBe(true);
  });
  it("rejects tampering, wrong key, old timestamps and garbage", async () => {
    const raw = '{"event":"invitee.created"}';
    const h = await sign(now / 1000, raw);
    expect(await verifyCalendlySignature(raw + " ", h, key, now)).toBe(false);
    expect(await verifyCalendlySignature(raw, h, "other", now)).toBe(false);
    expect(await verifyCalendlySignature(raw, await sign(now / 1000 - 600, raw), key, now)).toBe(false);
    expect(await verifyCalendlySignature(raw, "nonsense", key, now)).toBe(false);
    expect(await verifyCalendlySignature(raw, null, key, now)).toBe(false);
  });
});
