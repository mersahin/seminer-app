import { describe, expect, it } from "vitest";
import { renderConsultantNotice, sampleConsultantNotice } from "@/lib/consultant-notice";
import type { Seminar, Tenant } from "@/lib/data";

process.env.APP_URL = "https://seminer.example.com";

const tenant = { name: "Almanya'da Emlak", emailTemplates: {} } as unknown as Tenant;
const seminar = { title: "Ev Almak", slug: "ev", locale: "tr", timezone: "Europe/Berlin", startsAt: new Date("2026-12-21T19:00:00Z") } as Seminar;
const consultant = { id: "c1", name: "Betül Kaya", email: "betul@example.com", code: "betul" };
const withConsent = { id: "r1", firstName: "Ayşe", lastName: "Yılmaz", email: "ayse@example.com", phone: "+49 170 1", contactConsent: true, whatsappConsent: true };
const noConsent = { id: "r2", firstName: "Mehmet", lastName: "Demir", email: "mehmet@example.com", phone: "+49 170 2", contactConsent: false, whatsappConsent: false };

describe("renderConsultantNotice", () => {
  it("one person via own link: name in subject, contact shown with consent, invite link button", () => {
    const m = renderConsultantNotice({ tenant, seminar, consultant, people: [withConsent], via: "link" });
    expect(m.subject).toBe("Yeni katılımcı: Ayşe Yılmaz (Ev Almak)");
    expect(m.html).toContain("Merhaba Betül,");
    expect(m.html).toContain("ayse@example.com");
    expect(m.html).toContain("+49 170 1");
    expect(m.html).toContain("Sizin davet linkiniz");
    expect(m.link).toBe("https://seminer.example.com/s/ev/betul");
    // Extra paragraph only when someone has no consent.
    expect(m.text).not.toContain("İletişim izni olmayan");
    expect(m.html).not.toMatch(/DMN\s*Finanz/i);
  });
  it("hides email and phone of people without contact consent; bulk subject summarises", () => {
    const m = renderConsultantNotice({ tenant, seminar, consultant, people: [withConsent, noConsent], via: "manual" });
    expect(m.subject).toBe("Yeni katılımcı: Ayşe Yılmaz ve 1 kişi daha (Ev Almak)");
    expect(m.html).toContain("Mehmet Demir");
    expect(m.html).not.toContain("mehmet@example.com");
    expect(m.text).not.toContain("+49 170 2");
    expect(m.text).toContain("İletişim izni olmayan");
    expect(m.text).toContain("Yönetici size atadı");
  });
  it("uses the admin template with {consultant} and {count}", () => {
    const t2 = { ...tenant, emailTemplates: { "tr:consultant_notice": { subject: "{count} yeni kişi, {consultant}" } } } as unknown as Tenant;
    const m = renderConsultantNotice({ tenant: t2, seminar, consultant, people: [withConsent, noConsent], via: "pool" });
    expect(m.subject).toBe("2 yeni kişi, Betül");
  });
  it("German seminar gets German copy; sample data renders", () => {
    const de = { ...seminar, locale: "de" } as Seminar;
    const m = renderConsultantNotice({ tenant, seminar: de, ...sampleConsultantNotice("de"), via: "pool" });
    expect(m.subject).toContain("Neuer Teilnehmer");
    expect(m.text).toContain("keine Einwilligung");
  });
});
