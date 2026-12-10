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
