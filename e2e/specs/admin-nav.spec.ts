import { expect, test } from "@playwright/test";
import { adminLogin, createSeminar, uid } from "../helpers";

test.describe("Admin seminer listesi", () => {
  test.beforeEach(async ({ page }) => adminLogin(page));

  // Live 10 Dec: clicking a seminar on /admin sent a request but the page never changed.
  test("listeden seminere tıklanınca detay sayfası açılır", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    const title = `Tıklanan Seminer ${uid()}`;
    const s = await createSeminar({
      title,
      status: "draft",
      startsInMin: 10,
      distributionMode: "manual",
      formFields: [{ key: "test_alan", label: "test alan", type: "text", required: false }],
      whatsappChannelUrl: "https://example.org/wa",
    });
    await page.goto("/admin");
    await page.getByRole("link", { name: title }).first().click();
    await expect(page).toHaveURL(new RegExp(`/admin/seminars/${s.id}$`));
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe("Admin menüsü", () => {
  test.beforeEach(async ({ page }) => adminLogin(page));

  test("bölümler ve sekmeler her sayfaya götürür, aktif bölüm işaretli", async ({ page }) => {
    const main = page.getByRole("navigation", { name: "Ana menü" });
    await expect(main.getByRole("link", { name: "Seminerler" })).toHaveAttribute("aria-current", "page");
    // Top level holds only the six sections.
    await expect(main.getByRole("link")).toHaveCount(6);

    await main.getByRole("link", { name: "Danışmanlar" }).click();
    await expect(page).toHaveURL(/\/admin\/consultants$/);
    await main.getByRole("link", { name: "Leadler" }).click();
    await expect(page).toHaveURL(/\/admin\/leads$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Leadler");
    await main.getByRole("link", { name: /Gelen kutusu/ }).click();
    await expect(page).toHaveURL(/\/admin\/inbox$/);

    await main.getByRole("link", { name: "E-postalar" }).click();
    await expect(page.getByRole("heading", { name: "E-posta şablonları" })).toBeVisible();
    const emailTabs = page.getByRole("navigation", { name: "E-postalar menüsü" });
    await expect(emailTabs.getByRole("link", { name: "Şablonlar" })).toHaveAttribute("aria-current", "page");
    await emailTabs.getByRole("link", { name: "Gönderilenler" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Gönderilen e-postalar");
    await expect(main.getByRole("link", { name: "E-postalar" })).toHaveAttribute("aria-current", "page");

    await main.getByRole("link", { name: "Yönetim" }).click();
    await expect(page).toHaveURL(/\/admin\/settings$/);
    const adminTabs = page.getByRole("navigation", { name: "Yönetim menüsü" });
    for (const [label, path] of [["Adminler", "users"], ["Sistem durumu", "logs"], ["Yedekler", "backups"], ["Ayarlar", "settings"]]) {
      await adminTabs.getByRole("link", { name: label }).click();
      await expect(page).toHaveURL(new RegExp(`/admin/${path}$`));
      await expect(adminTabs.getByRole("link", { name: label })).toHaveAttribute("aria-current", "page");
    }

    await page.getByRole("link", { name: "Yenilikler" }).click();
    await expect(page).toHaveURL(/\/admin\/changelog$/);
    await expect(page.getByRole("link", { name: "Siteyi gör ↗" })).toHaveAttribute("href", "/");
  });

  // DMN 15 Dec: labels like "Gelen kutusu" / "Siteyi gör ↗" wrapped to two lines on laptop widths.
  test("menü etiketleri hiçbir genişlikte iki satıra bölünmez", async ({ page }) => {
    for (const width of [1024, 1100, 1180, 1280, 1440, 1600]) {
      await page.setViewportSize({ width, height: 700 });
      const wrapped = await page.evaluate(() =>
        [...document.querySelectorAll("header a, header button")]
          .filter((e) => (e as HTMLElement).offsetParent)
          .filter((e) => e.getBoundingClientRect().height > 40)
          .map((e) => e.textContent?.trim()),
      );
      expect(wrapped, `${width}px`).toEqual([]);
      const row = await page.evaluate(() => {
        const r = document.querySelector("header > div")!;
        return r.scrollWidth <= r.clientWidth;
      });
      expect(row, `${width}px taşma`).toBe(true);
    }
    // Between lg and xl the secondary links live in the Menü panel.
    await page.setViewportSize({ width: 1100, height: 700 });
    await expect(page.getByRole("navigation", { name: "Ana menü" }).first().getByRole("link")).toHaveCount(6);
    await page.getByRole("button", { name: "Menü" }).click();
    await page.getByRole("link", { name: "Yenilikler" }).click();
    await expect(page).toHaveURL(/\/admin\/changelog$/);
  });
});
