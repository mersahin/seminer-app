import { describe, expect, it } from "vitest";
import { waLink, waMessage, waNumber } from "@/lib/whatsapp";

describe("whatsapp", () => {
  it("normalises phone numbers for wa.me", () => {
    expect(waNumber("0176 123 45 67")).toBe("491761234567");
    expect(waNumber("+90 532 123 45 67")).toBe("905321234567");
    expect(waNumber("0049 (176) 1234567")).toBe("491761234567");
    expect(waNumber("abc")).toBeNull();
    expect(waNumber("")).toBeNull();
  });
  it("builds a prefilled message with the personal link and brand only", () => {
    const text = waMessage({ stage: "1d", locale: "tr", firstName: "Ali", title: "Ev Almak", startsAt: new Date("2026-12-21T19:00:00Z"), timezone: "Europe/Berlin", link: "https://x/j/abc", brand: "Almanya'da Emlak" });
    expect(text).toContain("Merhaba Ali");
    expect(text).toContain("yarın");
    expect(text).toContain("https://x/j/abc");
    expect(text).not.toContain("DMN");
    expect(waLink("491761234567", "a b")).toBe("https://wa.me/491761234567?text=a%20b");
  });
});
