import { describe, expect, it } from "vitest";
import { nextDayAtInZone as _nd, utcToZonedLocal, zonedLocalToUtc } from "@/lib/time";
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

describe("nextDayAtInZone", () => {
  it("next day 11:00 Berlin after a 21 Dec 20:00 seminar (winter, UTC+1)", () => {
    expect(_nd(new Date("2026-12-21T19:00:00Z"), "11:00", "Europe/Berlin").toISOString()).toBe("2026-12-22T10:00:00.000Z");
  });
  it("uses the local date, not the UTC date (late-night start)", () => {
    // 23:30 Berlin on 21 Dec = 22:30 UTC -> next local day is 22 Dec
    expect(_nd(new Date("2026-12-21T22:30:00Z"), "09:00", "Europe/Berlin").toISOString()).toBe("2026-12-22T08:00:00.000Z");
    // 00:30 Berlin on 22 Dec = 23:30 UTC on 21 Dec -> next local day is 23 Dec
    expect(_nd(new Date("2026-12-21T23:30:00Z"), "09:00", "Europe/Berlin").toISOString()).toBe("2026-12-23T08:00:00.000Z");
  });
  it("handles the DST switch (29 Mar 2026)", () => {
    expect(_nd(new Date("2026-03-28T19:00:00Z"), "11:00", "Europe/Berlin").toISOString()).toBe("2026-03-29T09:00:00.000Z");
  });
});
