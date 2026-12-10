import { expect, test } from "@playwright/test";
import { BRAND_FORBIDDEN, createConsultant, createSeminar, fillRegistration, insertRegistration, registrationByEmail, submitRegistration, uid } from "../helpers";
import { E2E } from "../env";

test.describe("DSGVO temelleri", () => {
  test("Impressum ve Datenschutz açılır; şirket bilgisi yalnızca burada görünür", async ({ page }) => {
    await page.goto("/impressum");
    await expect(page.getByRole("heading", { name: "Impressum" })).toBeVisible();
    await expect(page.getByText(E2E.legalCompany).first()).toBeVisible();
    await expect(page.getByText("Angaben gemäß § 5 DDG")).toBeVisible();
    await page.goto("/datenschutz");
    await expect(page.getByRole("heading", { name: "Datenschutzerklärung" })).toBeVisible();
    await expect(page.getByText(new RegExp(E2E.legalCompany)).first()).toBeVisible();
  });

  test("kayıt formunda iki onay kutusu: zorunlu gizlilik onayı + tek isteğe bağlı bilgilendirme onayı", async ({ page }) => {
    const s = await createSeminar();
    await page.goto(`/s/${s.slug}`);
    await expect(page.getByRole("link", { name: "Gizlilik politikası" })).toHaveAttribute("href", "/datenschutz");
    await expect(page.locator('input[type="checkbox"]')).toHaveCount(2);
    await expect(page.locator('input[name="updates"]')).not.toBeChecked();
    await expect(page.locator('footer').getByRole("link", { name: "Impressum" })).toBeVisible();

    const email = `onay-${uid()}@e2e.test`;
    await fillRegistration(page, { email, marketing: true });
    await submitRegistration(page);
    await expect(page).toHaveURL(/\/j\//);
    const r = await registrationByEmail(s.id, email);
    expect(r!.marketingConsent).toBe(true);
    expect(r!.whatsappConsent).toBe(false); // no phone given -> no WhatsApp consent stored
    expect(r!.consentPrivacyAt.getTime()).toBeGreaterThan(Date.now() - 5 * 60_000);
    expect(r!.consentVersion).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test("telefon girilmeden verilen WhatsApp onayı saklanmaz", async ({ page }) => {
    const s = await createSeminar();
    const email = `wa-telsiz-${uid()}@e2e.test`;
    await page.goto(`/s/${s.slug}`);
    await fillRegistration(page, { email, whatsapp: true });
    await submitRegistration(page);
    await expect(page).toHaveURL(/\/j\//);
    expect((await registrationByEmail(s.id, email))!.whatsappConsent).toBe(false);
  });

  test("sadece teknik çerezler: ziyaretçiye izleme çerezi konmaz", async ({ page, context }) => {
    const s = await createSeminar();
    await page.goto(`/s/${s.slug}`);
    expect((await context.cookies()).map((c) => c.name)).toEqual([]);
    await fillRegistration(page, { email: `cerez-${uid()}@e2e.test` });
    await submitRegistration(page);
    await expect(page).toHaveURL(/\/j\//);
    const cookies = await context.cookies();
    expect(cookies).toHaveLength(1);
    expect(cookies[0].httpOnly).toBe(true);
    expect(cookies[0].sameSite).toBe("Lax");
  });
});

test.describe("Marka: 'Almanya'da Emlak'", () => {
  test("herkese açık sayfalarda yasak şirket adı geçmez, marka adı görünür", async ({ page }) => {
    const c = await createConsultant();
    const s = await createSeminar({ consultantIds: [c.id] });
    const r = await insertRegistration(s.id, { consultantId: c.id });
    for (const path of ["/", `/s/${s.slug}`, `/s/${s.slug}/${c.code}`, `/j/${r.token}`]) {
      await page.goto(path);
      const html = await page.content();
      expect(html, path).not.toMatch(BRAND_FORBIDDEN);
      expect(html, path).not.toContain(E2E.legalCompany);
      await expect(page.locator("header").getByText(E2E.brand)).toBeVisible();
    }
    await expect(page).toHaveTitle(new RegExp(E2E.brand));
  });
});
