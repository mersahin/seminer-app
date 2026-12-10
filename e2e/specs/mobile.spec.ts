import { expect, test } from "@playwright/test";
import { createConsultant, createSeminar, fillRegistration, insertRegistration, submitRegistration, uid, waitForEmails } from "../helpers";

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
    await expect(page.getByRole("button", { name: "Kopyala" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
