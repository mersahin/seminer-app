import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { auditLog, seminars } from "../../src/db/schema";
import { adminLogin, createSeminar, db, insertRegistration, registrationsOf, uid } from "../helpers";

const row = (page: import("@playwright/test").Page, title: string) => page.locator("tr", { has: page.getByRole("link", { name: title, exact: true }) });

test.describe("Seminer silme", () => {
  test.beforeEach(async ({ page }) => adminLogin(page));

  test("verisi olmayan taslak listeden tek tıkla kalıcı silinir", async ({ page }) => {
    const title = `Boş Test ${uid()}`;
    const s = await createSeminar({ title, status: "draft" });
    await page.goto("/admin");
    await row(page, title).getByRole("button", { name: "sil", exact: true }).click();
    const dialog = page.locator("dialog[open]");
    await expect(dialog).toContainText("tamamen silinir");
    await dialog.getByRole("button", { name: "Evet, kalıcı sil" }).click();
    await expect(page.getByText("1 seminer kalıcı silindi")).toBeVisible();
    await expect(page.getByRole("link", { name: title, exact: true })).toHaveCount(0);
    expect(await db.select().from(seminars).where(eq(seminars.id, s.id))).toHaveLength(0);
    const logs = await db.select().from(auditLog).where(eq(auditLog.entityId, s.id));
    expect(logs.map((l) => l.action)).toContain("seminar.purge");
  });

  test("kayıtlı seminer Silinenler'e gider, linki kapanır, geri alınınca eski durumuna döner", async ({ page, request }) => {
    const title = `Kayıtlı Test ${uid()}`;
    const s = await createSeminar({ title, status: "published" });
    await insertRegistration(s.id);
    await page.goto(`/admin/seminars/${s.id}`);
    await page.getByRole("button", { name: "Semineri sil", exact: true }).click();
    const dialog = page.locator("dialog[open]");
    await expect(dialog).toContainText("Silinenler");
    await dialog.getByRole("button", { name: "Evet, sil" }).click();
    await expect(page.getByText("1 seminer Silinenler'e taşındı")).toBeVisible();
    await expect(page.getByRole("link", { name: title, exact: true })).toHaveCount(0);
    expect((await db.select().from(seminars).where(eq(seminars.id, s.id)))[0].status).toBe("deleted");
    expect(await registrationsOf(s.id)).toHaveLength(1);
    expect((await request.get(`/s/${s.slug}`)).status()).toBe(404);

    await page.getByRole("link", { name: /Silinenler \(\d+\)/ }).click();
    await row(page, title).getByRole("button", { name: "geri al" }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/seminars/${s.id}\\?restored=1`));
    await expect(page.getByText("Seminer geri alındı (yayında)")).toBeVisible();
    expect((await db.select().from(seminars).where(eq(seminars.id, s.id)))[0].status).toBe("published");
    expect((await request.get(`/s/${s.slug}`)).status()).toBe(200);
  });

  test("toplu silme: kayıtlıyı kalıcı silmek için SİL yazmak gerekir", async ({ page }) => {
    const a = await createSeminar({ title: `Toplu A ${uid()}`, status: "draft" });
    const b = await createSeminar({ title: `Toplu B ${uid()}`, status: "published" });
    await insertRegistration(b.id);
    await page.goto("/admin");
    await row(page, a.title).getByRole("checkbox").check();
    await row(page, b.title).getByRole("checkbox").check();
    await page.getByRole("button", { name: /Seçilenleri sil \(2\)/ }).click();
    const dialog = page.locator("dialog[open]");
    await dialog.getByLabel(/kalıcı sil/).check();
    const go = dialog.getByRole("button", { name: "Evet, kalıcı sil" });
    await expect(go).toBeDisabled();
    await dialog.getByRole("textbox").fill("sil");
    await expect(go).toBeEnabled();
    await go.click();
    await expect(page.getByText("2 seminer kalıcı silindi")).toBeVisible();
    expect(await db.select().from(seminars).where(eq(seminars.id, b.id))).toHaveLength(0);
    expect(await registrationsOf(b.id)).toHaveLength(0);
  });
});
