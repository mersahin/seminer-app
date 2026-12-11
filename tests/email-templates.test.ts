import { describe, expect, it } from "vitest";
import { defaultTemplate, fillHtml, fillSubject, htmlToText, resolveTemplate, sanitizeTemplateHtml } from "@/lib/email-templates";
import { renderEmail } from "@/lib/email";
import type { Seminar, Tenant } from "@/lib/data";
import type { Registration } from "@/lib/registration";

process.env.APP_URL = "https://seminer.example.com";

describe("template resolution", () => {
  it("seminar template wins over tenant default, which wins over built-in", () => {
    const tenantT = { "tr:reminder_5d": { subject: "Tenant {title}" } };
    expect(resolveTemplate("reminder_5d", "tr", {}).source).toBe("default");
    expect(resolveTemplate("reminder_5d", "tr", tenantT).subject).toBe("Tenant {title}");
    const r = resolveTemplate("reminder_5d", "tr", tenantT, { reminder_5d: { subject: "Seminer {title}" } });
    expect(r.subject).toBe("Seminer {title}");
    expect(r.html).toBe(defaultTemplate("reminder_5d", "tr").html); // field by field
    expect(r.source).toBe("seminar");
    expect(resolveTemplate("reminder_5d", "de", tenantT).source).toBe("default"); // other language
  });
  it("resend uses the confirmation template; confirmation can never be switched off", () => {
    expect(resolveTemplate("resend", "tr", { "tr:confirmation": { subject: "X" } }).subject).toBe("X");
    expect(resolveTemplate("confirmation", "tr", { "tr:confirmation": { off: true } }).off).toBe(false);
    expect(resolveTemplate("reminder_1h", "tr", {}, { reminder_1h: { off: true } }).off).toBe(true);
  });
});

describe("filling", () => {
  it("escapes text values, keeps html blocks, leaves unknown placeholders visible", () => {
    const v = { name: { text: "<Ali>" }, box: { text: "x", html: "<b>box</b>" } };
    expect(fillHtml("<p>{name} {box} {nope}</p>", v)).toBe("<p>&lt;Ali&gt; <b>box</b> {nope}</p>");
    expect(fillSubject("Hi {name}\n!", v)).toBe("Hi <Ali> !");
  });
  it("makes plain text from html", () => {
    expect(htmlToText('<p>Merhaba,</p><p><a href="https://x.y/j/a">Katıl</a></p><p>https://x.y/j/a</p>')).toBe("Merhaba,\nKatıl: https://x.y/j/a\nhttps://x.y/j/a");
  });
  it("removes scripts and event handlers", () => {
    const s = sanitizeTemplateHtml('<p onclick="x()">a</p><script>alert(1)</script><a href="javascript:alert(1)">b</a>');
    expect(s).not.toMatch(/script|onclick|javascript:/);
    expect(s).toContain("<p>a</p>");
  });
});

describe("renderEmail with templates", () => {
  const tenant = { name: "Almanya'da Emlak", emailTemplates: { "tr:confirmation": { html: "<p>Merhaba {name}!</p><p>{date}</p>" } } } as unknown as Tenant;
  const seminar = { title: "Ev", slug: "ev", locale: "tr", timezone: "Europe/Berlin", startsAt: new Date("2026-12-21T19:00:00Z"), meetingOpensBeforeMin: 15, emailTemplates: {} } as unknown as Seminar;
  const reg = { firstName: "Ayşe", token: "bakem4", timezone: "Europe/Berlin" } as Registration;
  it("uses the tenant html and still adds the legal footer", () => {
    const m = renderEmail({ tenant, seminar, registration: reg, kind: "confirmation" });
    expect(m.html).toContain("<p>Merhaba Ayşe!</p>");
    expect(m.html).toContain("/erstinformation");
    expect(m.subject).toBe("Kaydınız onaylandı: Ev");
  });
  it("seminar template overrides", () => {
    const m = renderEmail({ tenant, seminar: { ...seminar, emailTemplates: { confirmation: { subject: "Özel {title}", html: "<p>Özel</p>" } } } as Seminar, registration: reg, kind: "confirmation" });
    expect(m.subject).toBe("Özel Ev");
    expect(m.html).toContain("<p>Özel</p>");
  });
});
