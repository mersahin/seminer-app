import { describe, expect, it } from "vitest";
import { berlinToday, parseDay } from "../src/lib/lead-followup";
import { isFollowupStatus } from "../src/lib/lead-followup-status";

describe("lead follow-up helpers", () => {
  it("parses calendar days strictly", () => {
    expect(parseDay("2027-01-10")).toBe("2027-01-10");
    expect(parseDay("")).toBeNull();
    expect(parseDay(null)).toBeNull();
    expect(parseDay("2027-02-30")).toBeUndefined();
    expect(parseDay("10.01.2027")).toBeUndefined();
  });
  it("uses the Berlin calendar day", () => {
    expect(berlinToday(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
    expect(berlinToday(new Date("2026-12-31T22:30:00Z"))).toBe("2026-12-31");
  });
  it("knows the statuses", () => {
    expect(isFollowupStatus("customer")).toBe(true);
    expect(isFollowupStatus("boom")).toBe(false);
  });
});
