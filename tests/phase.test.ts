import { describe, expect, it } from "vitest";
import { decideLink, getPhase } from "@/lib/phase";

const s = { startsAt: new Date("2026-12-21T19:00:00Z"), durationMinutes: 90, meetingOpensBeforeMin: 15, bookingSwitchAfterMin: 45 };
const at = (iso: string) => new Date(iso);

describe("getPhase", () => {
  it("walks through all phases", () => {
    expect(getPhase(s, at("2026-12-21T18:44:59Z"))).toBe("before");
    expect(getPhase(s, at("2026-12-21T18:45:00Z"))).toBe("live");
    expect(getPhase(s, at("2026-12-21T19:44:59Z"))).toBe("live");
    expect(getPhase(s, at("2026-12-21T19:45:00Z"))).toBe("booking");
    expect(getPhase(s, at("2026-12-21T20:29:59Z"))).toBe("booking");
    expect(getPhase(s, at("2026-12-21T20:30:00Z"))).toBe("ended");
  });
  it("keeps the booking phase for bookingKeepMinutes after the end", () => {
    const k = { ...s, bookingKeepMinutes: 1440 };
    expect(getPhase(k, at("2026-12-21T20:30:00Z"))).toBe("booking");
    expect(getPhase(k, at("2026-12-22T20:29:59Z"))).toBe("booking");
    expect(getPhase(k, at("2026-12-22T20:30:00Z"))).toBe("ended");
    expect(getPhase({ ...s, bookingKeepMinutes: null }, at("2026-12-21T20:30:00Z"))).toBe("ended");
  });
  it("never ends before the booking switch", () => {
    expect(getPhase({ ...s, durationMinutes: 30 }, at("2026-12-21T19:40:00Z"))).toBe("live");
  });
});

describe("decideLink", () => {
  it("routes personal links", () => {
    expect(decideLink("personal", "before", { registered: true }).action).toBe("info");
    expect(decideLink("personal", "live", { registered: true }).action).toBe("meeting");
    expect(decideLink("personal", "booking", { registered: true }).action).toBe("booking");
    expect(decideLink("personal", "ended", { registered: true }).action).toBe("after");
  });
  it("routes referral and default links", () => {
    for (const lt of ["consultant", "default"] as const) {
      expect(decideLink(lt, "before", { registered: false }).action).toBe("form");
      expect(decideLink(lt, "live", { registered: false }).action).toBe("quick_form");
      expect(decideLink(lt, "live", { registered: true }).action).toBe("meeting");
      expect(decideLink(lt, "booking", { registered: false }).action).toBe("booking");
      expect(decideLink(lt, "ended", { registered: false }).action).toBe("after");
    }
  });
});
