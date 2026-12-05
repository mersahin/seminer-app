import { describe, expect, it } from "vitest";
import { renderEmail } from "@/lib/email";
import type { Seminar, Tenant } from "@/lib/data";
import type { Registration } from "@/lib/registration";

process.env.APP_URL = "https://seminer.example.com";

const tenant = { name: "Almanya'da Emlak" } as Tenant;
const seminar = {
  title: "Ev Almak",
  locale: "tr",
  timezone: "Europe/Berlin",
  startsAt: new Date("2026-12-21T19:00:00Z"),
  meetingOpensBeforeMin: 15,
} as Seminar;
const reg = { firstName: "Ayşe", token: "bakem4", timezone: "Europe/Istanbul" } as Registration;

describe("renderEmail", () => {
  it("confirmation shows German and local time and the personal link", () => {
    const m = renderEmail({ tenant, seminar, registration: reg, kind: "confirmation" });
    expect(m.link).toBe("https://seminer.example.com/j/bakem4");
    expect(m.text).toContain("22:00 (Sizin saatinizle, Europe/Istanbul)");
    expect(m.text).toContain("20:00"); // Germany
    expect(m.html).not.toContain("DMN");
  });
  it("starting_now has its own subject and join button", () => {
    const m = renderEmail({ tenant, seminar, registration: reg, kind: "starting_now" });
    expect(m.subject).toBe("Başlıyoruz: Ev Almak");
    expect(m.html).toContain("Şimdi katıl");
    expect(m.html).toContain("/j/bakem4");
  });
});
