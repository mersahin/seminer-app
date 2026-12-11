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
  it("every email carries the WhatsApp channel once and unsubscribe links in the footer", () => {
    const conf = renderEmail({ tenant, seminar, registration: reg, kind: "confirmation" });
    const rem = renderEmail({ tenant, seminar, registration: reg, kind: "reminder_5d" });
    for (const m of [conf, rem]) expect(m.html.split("whatsapp.com/channel/abc").length - 1).toBe(1);
    expect(conf.html).toContain("Tüm e-postalardan çık");
    expect(conf.html).not.toContain("?c=");
    expect(rem.html).toContain("?c=reminders");
    expect(rem.text).toContain("/abonelik/");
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

import { BUILTIN_STEPS, beforeLabel, effectiveSteps, normalizeSteps, toRule } from "@/lib/reminders";
import { defaultTemplate, kindsForSchedule, resolveTemplate } from "@/lib/email-templates";

describe("reminder schedules", () => {
  it("seminar schedule > tenant default > built-in", () => {
    expect(effectiveSteps(null)).toEqual(BUILTIN_STEPS);
    const ten = [{ kind: "reminder_1h", beforeMin: 120 }];
    expect(effectiveSteps(ten)).toEqual(ten);
    expect(effectiveSteps(ten, [])).toEqual([]); // seminar switched all reminders off
    expect(effectiveSteps(ten, [{ kind: "reminder_xabcd12", beforeMin: 30 }])[0].kind).toBe("reminder_xabcd12");
  });
  it("normalizes: sorts earliest first, drops invalid kinds, duplicates and out-of-range times", () => {
    const s = normalizeSteps([
      { kind: "reminder_1h", beforeMin: 60 },
      { kind: "reminder_xq1w2e3", beforeMin: 2880 },
      { kind: "reminder_1h", beforeMin: 90 },
      { kind: "evil", beforeMin: 100 },
      { kind: "reminder_xzzzz99", beforeMin: 2 },
      { kind: "reminder_3d", beforeMin: 99 * 1440 },
    ]);
    expect(s).toEqual([
      { kind: "reminder_xq1w2e3", beforeMin: 2880 },
      { kind: "reminder_1h", beforeMin: 60 },
    ]);
  });
  it("derives grace and lead time like the old fixed rules", () => {
    expect(toRule({ kind: "reminder_1h", beforeMin: 60 })).toMatchObject({ graceMin: 40, minLeadMin: 60 });
    expect(toRule({ kind: "reminder_24h", beforeMin: 1440 })).toMatchObject({ graceMin: 360, minLeadMin: 360 });
    expect(toRule({ kind: "reminder_5d", beforeMin: 7200 })).toMatchObject({ graceMin: 720, minLeadMin: 720 });
  });
  it("labels", () => {
    expect(beforeLabel(7200)).toBe("5 gün önce");
    expect(beforeLabel(90)).toBe("1 saat 30 dk önce");
  });
  it("added steps get a generic template and appear in the email list in order", () => {
    const steps = [{ kind: "reminder_xab12cd", beforeMin: 2880 }, { kind: "reminder_1h", beforeMin: 60 }];
    expect(kindsForSchedule(steps).map((k) => k.kind).slice(0, 3)).toEqual(["confirmation", "reminder_xab12cd", "reminder_1h"]);
    expect(defaultTemplate("reminder_xab12cd", "tr").subject).toBe("Hatırlatma: {title}");
    expect(resolveTemplate("reminder_xab12cd", "tr", {}, { reminder_xab12cd: { off: true } }).off).toBe(true);
  });
});
