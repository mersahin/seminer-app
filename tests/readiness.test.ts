import { describe, expect, it } from "vitest";
import { seminarReadiness, type ReadinessInput } from "../src/lib/readiness";

const now = new Date("2026-12-20T12:00:00Z");
const base: ReadinessInput = {
  seminarId: "s1",
  status: "published",
  meetingUrl: "https://zoom.us/j/123",
  startsAt: new Date("2026-12-21T19:00:00Z"),
  endAt: new Date("2026-12-21T20:30:00Z"),
  defaultBookingUrl: "https://cal.example/default",
  poolFallbackUrl: null,
  hasAfterRedirect: true,
  consultants: [{ name: "Ali", bookingUrl: "https://cal.example/ali", email: "ali@x.de" }],
  activeRegistrations: 100,
  unassigned: 0,
  manualDistribution: false,
  emailProblems: 0,
  emailsPerRegistrantLeft: 4,
  smtp2go: { configured: true, month: 1000, monthlyLimit: 10000, day: 0, dailyLimit: 0 },
  turnstileConfigured: true,
  now,
};
const levels = (i: Partial<ReadinessInput>) => Object.fromEntries(seminarReadiness({ ...base, ...i }).map((c) => [c.key, c.level]));

describe("seminar readiness", () => {
  it("all green when everything is set", () => {
    expect(seminarReadiness(base).every((c) => c.level === "ok")).toBe(true);
  });
  it("draft and missing meeting link are errors", () => {
    expect(levels({ status: "draft", meetingUrl: "" })).toMatchObject({ status: "error", meeting: "error" });
    expect(levels({ meetingUrl: "zoom.us/j/1" }).meeting).toBe("warn");
  });
  it("missing booking link: warn with default, error without", () => {
    const cs = [{ name: "Ayşe", bookingUrl: null, email: null }];
    expect(levels({ consultants: cs })).toMatchObject({ booking: "warn", "consultant-email": "warn" });
    expect(levels({ consultants: cs, defaultBookingUrl: null }).booking).toBe("error");
  });
  it("flags unassigned, email problems, missing stage 4 and turnstile", () => {
    expect(levels({ unassigned: 3, emailProblems: 2, hasAfterRedirect: false, turnstileConfigured: false })).toMatchObject({
      unassigned: "warn",
      "email-problems": "warn",
      after: "warn",
      turnstile: "warn",
    });
  });
  it("warns when the SMTP2GO quota will not cover the remaining emails", () => {
    expect(levels({ smtp2go: { configured: true, month: 9800, monthlyLimit: 10000, day: 0, dailyLimit: 0 } }).quota).toBe("warn");
    expect(levels({ smtp2go: { configured: true, month: 0, monthlyLimit: 0, day: 0, dailyLimit: 0 } }).quota).toBe("ok");
    expect(levels({ smtp2go: { configured: false, month: 0, monthlyLimit: 0, day: 0, dailyLimit: 0 } }).quota).toBeUndefined();
  });
  it("nothing to check once the seminar is over or archived", () => {
    expect(seminarReadiness({ ...base, now: new Date("2026-12-22T00:00:00Z") })).toEqual([]);
    expect(seminarReadiness({ ...base, status: "archived" })).toEqual([]);
  });
});
