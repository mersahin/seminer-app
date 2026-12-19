import { expect, test } from "@playwright/test";
import { adminLogin, createSeminar, insertRegistration, uid } from "../helpers";

const berlinToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

test.describe("Lead takibi", () => {
  test("durum, tekrar arama tarihi ve not kaydedilir; Leadler listesinde görünür ve filtrelenir", async ({ page }) => {
    const s = await createSeminar();
    const email = `takip-${uid()}@e2e.test`;
    const r = await insertRegistration(s.id, { email });
    await adminLogin(page);
    await page.goto(`/admin/leads/${r.id}`);

    const card = page.getByTestId("lead-followup");
    await card.getByLabel("Durum").selectOption("contacted");
    await card.getByLabel("Tekrar ara (tarih)").fill(berlinToday());
    await card.getByRole("button", { name: "Kaydet" }).click();
    await expect(card.getByRole("status")).toHaveText("Kaydedildi.");

    await card.getByLabel(/Not ekle/).fill("Aradım, ocakta tekrar konuşacağız.");
    await card.getByRole("button", { name: "Notu ekle" }).click();
    await expect(card.getByTestId("lead-notes")).toContainText("Aradım, ocakta tekrar konuşacağız.");
    await expect(card.getByLabel(/Not ekle/)).toHaveValue("");

    await page.reload();
    await expect(card.getByLabel("Durum")).toHaveValue("contacted");
    await expect(card).toContainText("Bugün aranacak");
    await expect(page.getByText("Takip durumu güncellendi: Görüşüldü")).toBeVisible();

    await page.goto(`/admin/leads?due=1&q=${encodeURIComponent(email)}`);
    const row = page.getByTestId("lead-row").filter({ hasText: email });
    await expect(row.getByTestId("lead-followup-cell")).toContainText("Görüşüldü");
    await page.goto(`/admin/leads?st=not_interested&q=${encodeURIComponent(email)}`);
    await expect(page.getByTestId("lead-row").filter({ hasText: email })).toHaveCount(0);
  });

  test("boş not reddedilir", async ({ page }) => {
    const s = await createSeminar();
    const r = await insertRegistration(s.id);
    await adminLogin(page);
    await page.goto(`/admin/leads/${r.id}`);
    const card = page.getByTestId("lead-followup");
    await card.getByLabel(/Not ekle/).fill("   ");
    await card.getByLabel(/Not ekle/).evaluate((el) => el.removeAttribute("required"));
    await card.getByRole("button", { name: "Notu ekle" }).click();
    await expect(card.getByRole("alert")).toHaveText("Not boş olamaz.");
  });
});
