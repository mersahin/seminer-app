import { expect, test } from "@playwright/test";
import { adminLogin, createConsultant, createSeminar, fillRegistration, insertRegistration, submitRegistration, uid, waitForEmails } from "../helpers";

test.describe("Mobil (Pixel 7)", () => {
  test("kayıt formu telefonda doldurulur, yatay kaydırma olmaz", async ({ page }) => {
    const c = await createConsultant();
    const s = await createSeminar({ consultantIds: [c.id] });
    await page.goto(`/s/${s.slug}/${c.code}`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const email = `mobil-${uid()}@e2e.test`;
    await fillRegistration(page, { email, phone: "+49 170 9999999" });
    await submitRegistration(page);
    await expect(page.getByText("Kaydınız tamamlandı!")).toBeVisible();
    await waitForEmails(email, 1, "confirmation");
  });

  test("geri sayım sayfası telefonda düzgün görünür", async ({ page }) => {
    const s = await createSeminar({ startsInMin: 2 * 24 * 60 });
    const r = await insertRegistration(s.id);
    await page.goto(`/j/${r.token}`);
    await expect(page.getByText("Seminer girişine kalan süre")).toBeVisible();
    await expect(page.getByRole("button", { name: "Kopyala" }).first()).toBeVisible(); // personal link
    await expect(page.getByTestId("invite-box").getByRole("button", { name: "Kopyala" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("admin menüsü telefonda Menü düğmesiyle açılır, gruplu ve taşmasız", async ({ page }) => {
    await adminLogin(page);
    await expect(page.getByRole("link", { name: "Danışmanlar", exact: true })).toHaveCount(0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: /Menü/ }).click();
    const menu = page.locator("#admin-mobile-menu");
    await expect(menu.getByText("Yönetim", { exact: true })).toBeVisible();
    await menu.getByRole("link", { name: "Gönderilenler" }).click();
    await expect(page).toHaveURL(/\/admin\/emails\/sent$/);
    await expect(page.locator("#admin-mobile-menu")).toHaveCount(0); // closes after navigating
    await page.getByRole("button", { name: /Menü/ }).click();
    await expect(page.locator("#admin-mobile-menu").getByRole("button", { name: "Çıkış" })).toBeVisible();
  });
});
