import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { tenants } from "../../src/db/schema";
import {
  adminLogin,
  BRAND_FORBIDDEN,
  createConsultant,
  createSeminar,
  db,
  emailRowsOf,
  fillRegistration,
  inbox,
  registrationByEmail,
  submitRegistration,
  tenant,
  uid,
  waitForEmails,
} from "../helpers";

async function register(page: import("@playwright/test").Page, path: string, email: string, opts: { updates?: boolean; firstName?: string } = {}) {
  await page.context().clearCookies();
  await page.goto(path);
  await fillRegistration(page, { email, marketing: opts.updates, firstName: opts.firstName });
  await submitRegistration(page);
  await expect(page).toHaveURL(/\/j\//);
}

test.describe("Danışmana yeni katılımcı bildirimi", () => {
  test("danışmanın kendi linkiyle kayıt: danışmana e-posta gider, izin varsa iletişim bilgisiyle", async ({ page }) => {
    const mail = `danisman-${uid()}@e2e.test`;
    const c = await createConsultant({ name: `Betül ${uid()}`, email: mail });
    const s = await createSeminar({ consultantIds: [c.id] });
    const email = `katilimci-${uid()}@e2e.test`;
    await register(page, `/s/${s.slug}/${c.code}`, email, { updates: true, firstName: "Zeynep" });
    const [m] = await waitForEmails(mail, 1, "consultant_notice");
    expect(m.subject).toContain("Yeni katılımcı: Zeynep Yılmaz");
    expect(m.htmlContent).toContain(email);
    expect(m.htmlContent).toContain("Sizin davet linkiniz");
    expect(m.htmlContent).toContain(`/s/${s.slug}/${c.code}`);
    expect(m.htmlContent).not.toMatch(BRAND_FORBIDDEN);
    expect(m.sender.name).not.toMatch(BRAND_FORBIDDEN);
    // Logged for "Gönderilenler" (not counted in the participant email stats).
    const reg = await registrationByEmail(s.id, email);
    await expect
      .poll(async () => (await emailRowsOf(reg!.id)).filter((x) => x.kind === "consultant_notice").map((x) => [x.toEmail, x.status]))
      .toEqual([[mail, "sent"]]);
  });

  test("havuzdan otomatik atama: izin yoksa e-posta adresi paylaşılmaz", async ({ page }) => {
    const mail = `havuz-${uid()}@e2e.test`;
    const c = await createConsultant({ email: mail });
    const s = await createSeminar({ consultantIds: [c.id] });
    const email = `gizli-${uid()}@e2e.test`;
    await register(page, `/s/${s.slug}`, email);
    const [m] = await waitForEmails(mail, 1, "consultant_notice");
    expect(m.htmlContent).toContain("Havuzdan otomatik atandı");
    expect(m.htmlContent).not.toContain(email);
    expect(m.textContent).toContain("izin yok, paylaşılmadı");
  });

  test("manuel toplu atama: tek özet e-posta; aynı danışmana tekrar atama yeni e-posta göndermez", async ({ page }) => {
    const mail = `manuel-${uid()}@e2e.test`;
    const c = await createConsultant({ name: `Manuel ${uid()}`, email: mail });
    const s = await createSeminar({ consultantIds: [c.id], distributionMode: "manual" });
    const e1 = `m1-${uid()}@e2e.test`;
    const e2 = `m2-${uid()}@e2e.test`;
    await register(page, `/s/${s.slug}`, e1);
    await register(page, `/s/${s.slug}`, e2);
    expect(await inbox(mail)).toHaveLength(0); // unassigned: nobody to tell yet

    await adminLogin(page);
    await page.goto(`/admin/seminars/${s.id}?f=unassigned#kayitlar`);
    await page.getByRole("checkbox", { name: /Ayşe Yılmaz seç/ }).first().check();
    await page.getByRole("checkbox", { name: /Ayşe Yılmaz seç/ }).nth(1).check();
    await page.locator('#bulk-assign select[name="consultantId"]').selectOption(c.id);
    await page.locator("#bulk-assign").getByRole("button", { name: "Ata" }).click();
    const [m] = await waitForEmails(mail, 1, "consultant_notice");
    expect(m.subject).toContain("ve 1 kişi daha");
    expect(m.htmlContent).toContain("Yönetici size atadı");

    // Same consultant again via the single-row form: no change, no second email.
    await page.goto(`/admin/seminars/${s.id}#kayitlar`);
    const row = page.locator("tr", { hasText: e1 });
    await row.getByRole("button", { name: /danışmanı değiştir/i }).click();
    await row.locator('select[name="consultantId"]').selectOption(c.id);
    await row.getByRole("button", { name: "Kaydet" }).click();
    await page.waitForTimeout(1000);
    expect((await inbox(mail)).filter((x) => x.tags.includes("consultant_notice"))).toHaveLength(1);
    expect((await registrationByEmail(s.id, e1))!.consultantId).toBe(c.id);
  });

  test("tek kaydı başka danışmana taşıma: yeni danışmana bildirim gider", async ({ page }) => {
    const a = await createConsultant({ name: `Eski ${uid()}`, email: `eski-${uid()}@e2e.test` });
    const bMail = `yeni-${uid()}@e2e.test`;
    const b = await createConsultant({ name: `Yeni ${uid()}`, email: bMail });
    const s = await createSeminar({ consultantIds: [a.id, b.id] });
    const email = `tasi-${uid()}@e2e.test`;
    await register(page, `/s/${s.slug}/${a.code}`, email);
    await adminLogin(page);
    await page.goto(`/admin/seminars/${s.id}`);
    const row = page.locator("tr", { hasText: email });
    await row.getByRole("button", { name: /danışmanı değiştir/i }).click();
    await row.locator('select[name="consultantId"]').selectOption(b.id);
    await row.getByRole("button", { name: "Kaydet" }).click();
    const [m] = await waitForEmails(bMail, 1, "consultant_notice");
    expect(m.htmlContent).toContain("Yönetici size atadı");
  });

  test("e-postası olmayan danışman: kayıt sorunsuz, bildirim yok; listede uyarı", async ({ page }) => {
    const c = await createConsultant({ name: `Epostasiz ${uid()}`, email: null });
    const s = await createSeminar({ consultantIds: [c.id] });
    await register(page, `/s/${s.slug}/${c.code}`, `epostasiz-${uid()}@e2e.test`);
    await adminLogin(page);
    await page.goto("/admin/consultants");
    await expect(page.locator("tr", { hasText: c.name }).getByText("e-posta yok")).toBeVisible();
  });

  test("şablon: metin düzenlenir, önizlenir ve kapatılınca bildirim gitmez", async ({ page }) => {
    const t = await tenant();
    const before = t.emailTemplates;
    try {
      await adminLogin(page);
      await page.goto("/admin/emails");
      await page.getByRole("link", { name: "Danışmana yeni katılımcı bildirimi Türkçe düzenle" }).click();
      await page.locator("#tpl-subject").fill("{count} yeni kişi var, {consultant}");
      // live preview filled with a sample consultant and 2 sample participants
      await expect(page.getByTestId("preview-subject")).toHaveText("2 yeni kişi var, Ahmet");
      await expect(page.frameLocator('iframe[title="E-posta önizlemesi"]').getByText("izin yok, paylaşılmadı").first()).toBeVisible();
      await page.getByRole("button", { name: "Kaydet" }).click();
      await expect(page.getByText(/Kaydedildi/)).toBeVisible();

      const mail = `tpl-${uid()}@e2e.test`;
      const c = await createConsultant({ name: `Kemal ${uid()}`, email: mail });
      const s = await createSeminar({ consultantIds: [c.id] });
      await register(page, `/s/${s.slug}/${c.code}`, `tpl-k-${uid()}@e2e.test`);
      const [m] = await waitForEmails(mail, 1, "consultant_notice");
      expect(m.subject).toBe("1 yeni kişi var, Kemal");
      expect(m.htmlContent).toContain("/datenschutz"); // legal footer always added

      // Switch off: next registration sends no notice; the text stays saved.
      await adminLogin(page); // registering cleared the cookies
      await page.goto("/admin/emails/edit?kind=consultant_notice&lang=tr");
      await page.getByLabel(/Bu e-postayı gönderme/).check();
      await page.getByRole("button", { name: "Kaydet" }).click();
      await expect(page.getByText(/Kaydedildi/)).toBeVisible();
      await expect.poll(async () => (await tenant()).emailTemplates["tr:consultant_notice"]?.off).toBe(true);
      expect((await tenant()).emailTemplates["tr:consultant_notice"]?.subject).toBe("{count} yeni kişi var, {consultant}");
      await register(page, `/s/${s.slug}/${c.code}`, `tpl-k2-${uid()}@e2e.test`);
      await page.waitForTimeout(1000);
      expect((await inbox(mail)).filter((x) => x.tags.includes("consultant_notice"))).toHaveLength(1);
    } finally {
      await db.update(tenants).set({ emailTemplates: before }).where(eq(tenants.id, t.id));
    }
  });
});
