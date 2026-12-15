import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { adminUsers } from "../../src/db/schema";
import { hashPassword } from "../../src/lib/auth";
import { codeForStep, stepAt } from "../../src/lib/totp";
import { adminLogin, db, tenant, uid } from "../helpers";

const PASSWORD = "iki-adim-test-sifresi-123";

async function loginWithPassword(page: import("@playwright/test").Page, email: string) {
  await page.goto("/admin/login");
  await page.getByLabel("E-posta").fill(email);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
}

test("iki adımlı doğrulama: açma, kodla giriş, kurtarma kodu, süper admin sıfırlama", async ({ page, context }) => {
  const t = await tenant();
  const email = `iki-adim-${uid()}@e2e.test`;
  await db.insert(adminUsers).values({ tenantId: t.id, email, passwordHash: await hashPassword(PASSWORD), role: "admin" });

  // Without 2FA the login goes straight in.
  await loginWithPassword(page, email);
  await expect(page).toHaveURL(/\/admin$/);

  // Turn it on in Ayarlar.
  await page.goto("/admin/settings");
  const card = page.locator("#iki-adim");
  await expect(card.getByText("Kapalı")).toBeVisible();
  await card.getByLabel("Şifreniz").fill("yanlis-sifre-123456");
  await card.getByRole("button", { name: "İki adımlı doğrulamayı aç" }).click();
  await expect(card.getByRole("alert")).toHaveText("Şifre hatalı");
  await card.getByLabel("Şifreniz").fill(PASSWORD);
  await card.getByRole("button", { name: "İki adımlı doğrulamayı aç" }).click();
  await expect(card.getByTestId("totp-qr").locator("svg")).toBeVisible();
  const secret = (await card.getByTestId("totp-secret").innerText()).replace(/\s/g, "");
  expect(secret).toMatch(/^[A-Z2-7]{32}$/);
  await card.getByLabel(/6 haneli kod/).fill("000000");
  await card.getByRole("button", { name: "Doğrula ve aç" }).click();
  await expect(card.getByRole("alert")).toContainText("Kod tutmadı");
  await card.getByLabel(/6 haneli kod/).fill(await codeForStep(secret, stepAt(Date.now())));
  await card.getByRole("button", { name: "Doğrula ve aç" }).click();
  await expect(card.getByText("İki adımlı doğrulama açıldı.")).toBeVisible();
  const codes = (await card.getByTestId("recovery-codes").locator("li").allInnerTexts()).map((s) => s.trim());
  expect(codes).toHaveLength(10);

  // Log out: now the password alone is not enough.
  await context.clearCookies();
  await loginWithPassword(page, email);
  await expect(page.getByLabel("Doğrulama kodu")).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login$/); // no session yet

  await loginWithPassword(page, email);
  await page.getByLabel("Doğrulama kodu").fill("000000");
  await page.getByRole("button", { name: "Doğrula ve giriş yap" }).click();
  await expect(page.getByText("Kod hatalı")).toBeVisible();
  // The setup code used the current step; the next step's code is also accepted (clock drift window).
  await page.getByLabel("Doğrulama kodu").fill(await codeForStep(secret, stepAt(Date.now()) + 1));
  await page.getByRole("button", { name: "Doğrula ve giriş yap" }).click();
  await expect(page).toHaveURL(/\/admin$/);

  // Recovery code works once.
  await context.clearCookies();
  await loginWithPassword(page, email);
  await page.getByLabel("Doğrulama kodu").fill(codes[0].toUpperCase());
  await page.getByRole("button", { name: "Doğrula ve giriş yap" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  let [u] = await db.select().from(adminUsers).where(eq(adminUsers.email, email));
  expect(u.totpRecoveryHashes).toHaveLength(9);
  await page.goto("/admin/settings");
  await expect(page.locator("#iki-adim").getByText("Kullanılmamış kurtarma kodu: 9")).toBeVisible();

  await context.clearCookies();
  await loginWithPassword(page, email);
  await page.getByLabel("Doğrulama kodu").fill(codes[0]);
  await page.getByRole("button", { name: "Doğrula ve giriş yap" }).click();
  await expect(page.getByText("Kod hatalı")).toBeVisible();

  // Lost phone: a superadmin resets it.
  await context.clearCookies();
  await adminLogin(page);
  await page.goto("/admin/users");
  const row = page.getByRole("row").filter({ hasText: email });
  await expect(row.getByText("Açık")).toBeVisible();
  await row.getByRole("button", { name: "2FA'yı sıfırla" }).click();
  await expect(row.getByText("Kapalı")).toBeVisible();
  [u] = await db.select().from(adminUsers).where(eq(adminUsers.email, email));
  expect(u.totpEnabledAt).toBeNull();
  expect(u.totpSecret).toBeNull();

  await context.clearCookies();
  await loginWithPassword(page, email);
  await expect(page).toHaveURL(/\/admin$/);
});
