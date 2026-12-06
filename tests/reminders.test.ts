import { describe, expect, it } from "vitest";
import { REMINDERS, reminderDue, reminderSchedule } from "@/lib/reminders";
import { renderEmail } from "@/lib/email";
import type { Seminar, Tenant } from "@/lib/data";
import type { Registration } from "@/lib/registration";

process.env.APP_URL = "https://seminer.example.com";
const H = 3600_000;
const D = 24 * H;
const start = new Date("2026-12-21T19:00:00Z");
const rule = (k: string) => REMINDERS.find((r) => r.kind === k)!;

describe("reminder schedule", () => {
  it("has 5d, 3d, 1d and 1h in order", () => {
    expect(reminderSchedule(start).map((r) => r.at.toISOString())).toEqual([
      "2026-12-16T19:00:00.000Z",
      "2026-12-18T19:00:00.000Z",
      "2026-12-20T19:00:00.000Z",
      "2026-12-21T18:00:00.000Z",
    ]);
  });
  it("5d is due only inside its window for early registrants", () => {
    const early = new Date(start.getTime() - 10 * D);
    const r = rule("reminder_5d");
    expect(reminderDue(r, start, early, new Date(start.getTime() - 5 * D - 60_000))).toBe(false);
    expect(reminderDue(r, start, early, new Date(start.getTime() - 5 * D + 15 * 60_000))).toBe(true);
    expect(reminderDue(r, start, early, new Date(start.getTime() - 5 * D + 13 * H))).toBe(false);
    // registered 4 days before: no 5d reminder
    expect(reminderDue(r, start, new Date(start.getTime() - 4 * D), new Date(start.getTime() - 5 * D + 60_000))).toBe(false);
  });
  it("1h needs the registration to be at least 2h before start", () => {
    const r = rule("reminder_1h");
    const now = new Date(start.getTime() - H + 5 * 60_000);
    expect(reminderDue(r, start, new Date(start.getTime() - 3 * H), now)).toBe(true);
    expect(reminderDue(r, start, new Date(start.getTime() - 90 * 60_000), now)).toBe(false);
  });
});

describe("email copy per kind", () => {
  const tenant = { name: "Almanya'da Emlak" } as Tenant;
  const seminar = { title: "Ev Almak", slug: "ev-almak", locale: "tr", timezone: "Europe/Berlin", startsAt: start, meetingOpensBeforeMin: 15, whatsappChannelUrl: "https://whatsapp.com/channel/abc" } as Seminar;
  const reg = { firstName: "Ayşe", token: "bakem4", timezone: "Europe/Berlin" } as Registration;
  it("every reminder has a distinct subject and body", () => {
    const kinds = ["confirmation", "reminder_5d", "reminder_3d", "reminder_24h", "reminder_1h", "starting_now", "reminder_waiting", "reminder_missed"] as const;
    const mails = kinds.map((kind) => renderEmail({ tenant, seminar, registration: reg, kind }));
    expect(new Set(mails.map((m) => m.subject)).size).toBe(kinds.length);
    expect(new Set(mails.map((m) => m.text)).size).toBe(kinds.length);
    for (const m of mails) expect(m.html).not.toMatch(/DMN/);
  });
  it("confirmation carries the WhatsApp channel, reminders do not", () => {
    expect(renderEmail({ tenant, seminar, registration: reg, kind: "confirmation" }).html).toContain("whatsapp.com/channel/abc");
    expect(renderEmail({ tenant, seminar, registration: reg, kind: "reminder_5d" }).html).not.toContain("whatsapp.com/channel/abc");
  });
  it("3d reminder includes the share link of the seminar", () => {
    expect(renderEmail({ tenant, seminar, registration: reg, kind: "reminder_3d" }).text).toContain("https://seminer.example.com/s/ev-almak");
  });
  it("German copy", () => {
    const m = renderEmail({ tenant, seminar: { ...seminar, locale: "de" }, registration: reg, kind: "reminder_5d" });
    expect(m.subject).toBe("Noch 5 Tage: Ev Almak");
  });
});

describe("attendance follow-ups", () => {
  const tenant = { name: "Almanya'da Emlak" } as Tenant;
  const seminar = { title: "Ev Almak", slug: "ev-almak", locale: "tr", timezone: "Europe/Berlin", startsAt: start, meetingOpensBeforeMin: 15 } as Seminar;
  const reg = { firstName: "Ayşe", token: "bakem4", timezone: "Europe/Berlin" } as Registration;
  it("waiting email has a join button and the personal link, no date block", () => {
    const m = renderEmail({ tenant, seminar, registration: reg, kind: "reminder_waiting" });
    expect(m.subject).toBe("Sizi bekliyoruz: Ev Almak başladı");
    expect(m.html).toContain("Hemen katıl");
    expect(m.html).toContain("/j/bakem4");
    expect(m.html).not.toContain("Tarih ve saat");
  });
  it("missed email offers a free appointment", () => {
    const m = renderEmail({ tenant, seminar, registration: reg, kind: "reminder_missed" });
    expect(m.subject).toContain("göremedik");
    expect(m.html).toContain("Ücretsiz randevu al");
  });
});
