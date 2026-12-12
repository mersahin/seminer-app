import { describe, expect, it } from "vitest";
import { smtp2goHasRoom, smtp2goLimits, smtp2goShare } from "../src/lib/smtp2go-quota";
import type { AppEnv } from "../src/lib/env";
import { providerOf } from "../src/lib/email-log";

describe("smtp2go quota", () => {
  it("defaults to the Starter plan, reads env and admin overrides (0 = no limit)", () => {
    expect(smtp2goLimits({} as AppEnv)).toEqual({ monthlyLimit: 10000, dailyLimit: 0 });
    expect(smtp2goLimits({ SMTP2GO_MONTHLY_LIMIT: "1000", SMTP2GO_DAILY_LIMIT: "200" } as AppEnv)).toEqual({ monthlyLimit: 1000, dailyLimit: 200 });
    // Admin setting wins over env; junk values fall through.
    expect(smtp2goLimits({ SMTP2GO_MONTHLY_LIMIT: "1000", SMTP2GO_DAILY_LIMIT: "200" } as AppEnv, { monthlyLimit: 20000, dailyLimit: 0 })).toEqual({ monthlyLimit: 20000, dailyLimit: 0 });
    expect(smtp2goLimits({} as AppEnv, { monthlyLimit: -1, dailyLimit: "x" })).toEqual({ monthlyLimit: 10000, dailyLimit: 0 });
    expect(smtp2goLimits({ SMTP2GO_MONTHLY_LIMIT: "10000", SMTP2GO_DAILY_LIMIT: "0" } as AppEnv)).toEqual({ monthlyLimit: 10000, dailyLimit: 0 });
  });
  it("stops just before a limit", () => {
    const u = { day: 0, month: 0, dailyLimit: 200, monthlyLimit: 1000 };
    expect(smtp2goHasRoom(u)).toBe(true);
    expect(smtp2goHasRoom({ ...u, day: 195 })).toBe(false);
    expect(smtp2goHasRoom({ ...u, month: 995 })).toBe(false);
    expect(smtp2goHasRoom({ ...u, day: 5000, dailyLimit: 0, month: 10, monthlyLimit: 10000 })).toBe(true);
  });
  it("share is the tighter of day and month", () => {
    expect(smtp2goShare({ day: 160, month: 300, dailyLimit: 200, monthlyLimit: 1000 })).toBeCloseTo(0.8);
  });
  it("tells providers apart by id format", () => {
    expect(providerOf("<202612110000.123@smtp-relay.mailin.fr>")).toBe("Brevo");
    expect(providerOf("1tAbCd-XyZ123-4q")).toBe("SMTP2GO");
  });
});
