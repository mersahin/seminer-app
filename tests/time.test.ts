import { describe, expect, it } from "vitest";
import { utcToZonedLocal, zonedLocalToUtc } from "@/lib/time";
import { buildIcs } from "@/lib/calendar";

describe("time zones", () => {
  it("converts German winter time", () => {
    expect(zonedLocalToUtc("2026-12-21T20:00", "Europe/Berlin").toISOString()).toBe("2026-12-21T19:00:00.000Z");
  });
  it("converts German summer time", () => {
    expect(zonedLocalToUtc("2027-07-01T20:00", "Europe/Berlin").toISOString()).toBe("2027-07-01T18:00:00.000Z");
  });
  it("round-trips", () => {
    const d = zonedLocalToUtc("2027-03-28T20:00", "Europe/Berlin");
    expect(utcToZonedLocal(d, "Europe/Berlin")).toBe("2027-03-28T20:00");
  });
});

describe("ics", () => {
  it("builds a UTC event with the personal link", () => {
    const ics = buildIcs({ uid: "x@y", title: "Seminer", description: "Açıklama", url: "https://a.de/j/abc", start: new Date("2026-12-21T19:00:00Z"), durationMinutes: 90 });
    expect(ics).toContain("DTSTART:20261221T190000Z");
    expect(ics).toContain("https://a.de/j/abc");
  });
});
