import { expect, test } from "@playwright/test";
import { and, desc, eq } from "drizzle-orm";
import { auditLog, registrations } from "../../src/db/schema";
import { adminLogin, createConsultant, createSeminar, db, insertRegistration, uid } from "../helpers";

const byId = async (id: string) => (await db.select().from(registrations).where(eq(registrations.id, id)))[0];

test.describe("Kayıtlı kişinin bilgilerini düzenleme", () => {
  test.beforeEach(async ({ page }) => adminLogin(page));

  test("telefon kalemle düzeltilir, normalize edilir, hatada girilen kalır, WhatsApp listesi güncellenir", async ({ page }) => {
    const s = await createSeminar();
    const r = await insertRegistration(s.id, { firstName: "Telefon", lastName: `Yanlis ${uid()}`, phone: "0176 12", whatsappConsent: true });
    const taken = await insertRegistration(s.id, { firstName: "Baska", lastName: `Kisi ${uid()}` });

    await page.goto(`/admin/seminars/${s.id}`);
    const row = page.locator(`tr[data-registration="${r.id}"]`);
    await row.getByRole("button", { name: /İletişim bilgilerini düzenle/ }).click();
    const phone = row.getByLabel("Telefon", { exact: true });
    // Invalid Turkish number: message shown, input kept.
    await phone.fill("+90 532 12");
    await row.getByRole("button", { name: "Kaydet" }).click();
    await expect(row.getByRole("alert")).toContainText("Türkiye numarası geçersiz");
    await expect(phone).toHaveValue("+90 532 12");
    // Duplicate email inside the seminar is refused.
    await row.getByLabel("E-posta", { exact: true }).fill(taken.email.toUpperCase());
    await phone.fill("+90 532 123 45 67");
    await row.getByRole("button", { name: "Kaydet" }).click();
    await expect(row.getByRole("alert")).toContainText("zaten başka bir kayıt var");
    await expect(row.getByLabel("E-posta", { exact: true })).toHaveValue(taken.email.toUpperCase());
    // Valid: back to text, stored as E.164.
    await row.getByLabel("E-posta", { exact: true }).fill(r.email);
    await row.getByRole("button", { name: "Kaydet" }).click();
    await expect(row.getByRole("button", { name: /İletişim bilgilerini düzenle/ })).toContainText("+90 532 123 45 67");
    expect((await byId(r.id)).phone).toBe("+905321234567");

    // Audit entry with masked values only.
    const [a] = await db.select().from(auditLog).where(and(eq(auditLog.action, "registration.update"), eq(auditLog.entityId, r.id))).orderBy(desc(auditLog.createdAt)).limit(1);
    expect(a).toBeTruthy();
    expect(JSON.stringify(a.details)).not.toContain("5321234567");
    expect(JSON.stringify(a.details)).toContain("phone");

    // Search with a differently formatted number finds it.
    await page.getByPlaceholder("İsim, e-posta, telefon, danışman…").fill("0532 123 45");
    await page.getByRole("button", { name: "Ara", exact: true }).click();
    await expect(page.locator("tbody tr", { hasText: r.lastName })).toBeVisible();
    await expect(page.locator("tbody tr", { hasText: taken.lastName })).toHaveCount(0);

    // WhatsApp list shows the new number and a working wa.me link.
    await page.goto(`/admin/seminars/${s.id}/whatsapp`);
    await expect(page.getByText("+90 532 123 45 67")).toBeVisible();
    expect(await page.getByRole("link", { name: "WhatsApp'ta aç" }).getAttribute("href")).toMatch(/^https:\/\/wa\.me\/905321234567\?/);

    // Phone edit right in the WhatsApp list; clearing it removes the person from the list.
    await page.getByRole("button", { name: /Telefonu düzenle/ }).click();
    await page.getByLabel("Telefon", { exact: true }).fill("");
    await page.getByRole("button", { name: "Kaydet" }).click();
    await expect(page.getByText(r.lastName)).toHaveCount(0);
    const after = await byId(r.id);
    expect(after.phone).toBeNull();
    expect(after.whatsappConsent).toBe(false);
  });

  test("ad soyad ve WhatsApp onayı düzenlenir; Esc değişiklik yapmadan kapatır; danışman sayfasında da çalışır", async ({ page }) => {
    const c = await createConsultant();
    const s = await createSeminar({ consultantIds: [c.id] });
    const r = await insertRegistration(s.id, { consultantId: c.id, source: "consultant_link", firstName: "Eski", lastName: `Ad ${uid()}`, phone: "+491701234567" });

    await page.goto(`/admin/seminars/${s.id}`);
    let row = page.locator(`tr[data-registration="${r.id}"]`);
    await row.getByRole("button", { name: /Adı düzenle/ }).click();
    await row.getByLabel("Ad", { exact: true }).fill("Vazgeçilen");
    await page.keyboard.press("Escape");
    await expect(row.getByRole("button", { name: /Adı düzenle/ })).toContainText("Eski");

    await row.getByRole("button", { name: /Adı düzenle/ }).click();
    await row.getByLabel("Ad", { exact: true }).fill("  Yeni  ");
    await row.getByRole("button", { name: "Kaydet" }).click();
    await expect(row.getByRole("button", { name: /Adı düzenle/ })).toContainText("Yeni");
    expect((await byId(r.id)).firstName).toBe("Yeni");

    // Consultant page: tick WhatsApp consent.
    await page.goto(`/admin/consultants/${c.id}`);
    row = page.locator(`tr[data-registration="${r.id}"]`);
    await row.getByRole("button", { name: /İletişim bilgilerini düzenle/ }).click();
    await row.getByLabel("WhatsApp hatırlatma onayı var").check();
    await row.getByRole("button", { name: "Kaydet" }).click();
    await expect(row.getByText("WA", { exact: true })).toBeVisible();
    expect((await byId(r.id)).whatsappConsent).toBe(true);
  });
});
