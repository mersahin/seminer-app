import { describe, expect, it } from "vitest";
import { hashIp, maskEmail, scrubText } from "@/lib/privacy";

describe("privacy helpers", () => {
  it("masks emails", () => {
    expect(maskEmail("mehmet.yilmaz@gmail.com")).toBe("m***z@g***.com");
    expect(maskEmail("ab@x.de")).toBe("a***@x***.de");
    expect(maskEmail(null)).toBeNull();
    expect(maskEmail("nope")).toBe("***");
  });
  it("scrubs emails inside text", () => {
    expect(scrubText("duplicate key for ali.veli@web.de and x@y.com")).toBe("duplicate key for a***i@w***.de and x***@y***.com");
  });
  it("hashes IPs with a monthly key", async () => {
    const jan = new Date("2026-01-15T00:00:00Z");
    const a = await hashIp("1.2.3.4", "secret", jan);
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(await hashIp("1.2.3.4", "secret", jan)).toBe(a);
    expect(await hashIp("1.2.3.5", "secret", jan)).not.toBe(a);
    expect(await hashIp("1.2.3.4", "secret", new Date("2026-02-01T00:00:00Z"))).not.toBe(a);
    expect(await hashIp(null, "secret")).toBeNull();
  });
});
