import { describe, expect, it } from "vitest";
import { resolveBooking } from "@/lib/booking";

const base = { seminarDefault: "https://s", tenantDefault: "https://t", poolFallbackUrl: "https://pool" };

describe("resolveBooking", () => {
  it("seminar-specific link wins over the consultant default", () => {
    expect(resolveBooking({ ...base, hasConsultant: true, seminarOverride: "https://o", consultantDefault: "https://c" })).toEqual({ url: "https://o", source: "seminar_consultant" });
  });
  it("falls back to consultant default, then seminar, then tenant", () => {
    expect(resolveBooking({ ...base, hasConsultant: true, seminarOverride: " ", consultantDefault: "https://c" }).source).toBe("consultant");
    expect(resolveBooking({ ...base, hasConsultant: true }).source).toBe("seminar");
    expect(resolveBooking({ hasConsultant: true, tenantDefault: "https://t" }).source).toBe("tenant");
    expect(resolveBooking({ hasConsultant: true })).toEqual({ url: null, source: "none" });
  });
  it("without a consultant the pool fallback wins and overrides are ignored", () => {
    expect(resolveBooking({ ...base, hasConsultant: false, seminarOverride: "https://o" })).toEqual({ url: "https://pool", source: "pool_fallback" });
    expect(resolveBooking({ hasConsultant: false, seminarDefault: "https://s" }).source).toBe("seminar");
  });
});
