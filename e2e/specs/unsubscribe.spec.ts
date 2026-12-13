import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { emailPreferences, registrations, tenants } from "../../src/db/schema";
import {
  adminLogin,
  createSeminar,
  db,
  emailRowsOf,
  fillRegistration,
  inbox,
  registrationByEmail,
  runCron,
  submitRegistration,
  tenant,
  uid,
  waitForEmails,
  type CapturedEmail,
} from "../helpers";
import { E2E } from "../env";

const H = 60;
const links = (m: CapturedEmail) => [...m.htmlContent.matchAll(/href="([^"]*\/abonelik\/[^"]*)"/g)].map((x) => x[1].replace(/&amp;/g, "&"));

test.describe("E-posta alt bilgisi ve abonelikten çıkma", () => {
  test("onay e-postasında WhatsApp kanalı ve 'tüm e-postalardan çık' linki var; tek tık başlığı gönderilir", async ({ page }) => {
    const channel = `${E2E.stubURL}/wa/alt-${uid()}`;
    const s = await createSeminar({ whatsappChannelUrl: channel });
    const email = `alt-${uid()}@e2e.test`;
    await page.goto(`/s/${s.slug}`);
    await fillRegistration(page, { email });
    await submitRegistration(page);
    const [m] = await waitForEmails(email, 1, "confirmation");
    expect(m.htmlContent.split(channel).length - 1).toBe(1);
    expect(m.htmlContent).toContain("WhatsApp kanalına katıl");
    const l = links(m);
    expect(l).toHaveLength(1); // confirmation: only "all"
    expect(m.htmlContent).toContain("Tüm e-postalardan çık");
    const headers = (m as unknown as { headers?: Record<string, string> }).headers ?? {};
    expect(headers["List-Unsubscribe"]).toMatch(/\/api\/unsubscribe\//);
    expect(headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  });

  test("hatırlatmalardan çıkan kişi hatırlatma almaz, diğer türler açık kalır", async ({ page, request }) => {
    const s = await createSeminar({ startsInMin: 5 * 24 * H - 10 });
    const email = `kat-${uid()}@e2e.test`;
    await page.goto(`/s/${s.slug}`);
    await fillRegistration(page, { email });
    await submitRegistration(page);
    await waitForEmails(email, 1, "confirmation");
    const reg = await registrationByEmail(s.id, email);
    // Registered long enough before the 5-day reminder was due (late sign-ups never get it).
    await db.update(registrations).set({ createdAt: new Date(Date.now() - 2 * 24 * 60 * 60_000) }).where(eq(registrations.id, reg!.id));
    const [conf] = await inbox(email);
    const all = links(conf)[0];
    await page.goto(`${all}?c=reminders`);
    const form = page.getByTestId("preferences");
    await expect(form).toContainText("Seminer hatırlatmaları");
    await expect(form.locator('input[value="reminders"]')).not.toBeChecked();
    await expect(form.locator('input[value="followup"]')).toBeChecked();
    await form.getByRole("button", { name: "Kaydet" }).click();
    await expect(form.getByRole("status")).toContainText("Kaydedildi");
    const t = await tenant();
    const [pref] = await db.select().from(emailPreferences).where(eq(emailPreferences.emailNormalized, email));
    expect(pref.tenantId).toBe(t.id);
    expect(pref.unsubscribed).toEqual(["reminders"]);

    await runCron(request);
    const rows = await emailRowsOf(reg!.id);
    expect(rows.find((r) => r.kind === "confirmation")?.bodyHtml).toContain("/abonelik/");
    const r5 = rows.find((r) => r.kind === "reminder_5d");
    expect(r5?.status).toBe("unsubscribed");
    expect((await inbox(email)).filter((e) => e.tags.includes("reminder_5d"))).toHaveLength(0);
  });

  test("tüm e-postalardan çıkma ve yeniden abone olma; tek tık POST da çalışır", async ({ page, request }) => {
    const s = await createSeminar();
    const email = `tum-${uid()}@e2e.test`;
    await page.goto(`/s/${s.slug}`);
    await fillRegistration(page, { email, marketing: true });
    await submitRegistration(page);
    const [m] = await waitForEmails(email, 1, "confirmation");
    const url = links(m)[0];
    await page.goto(url);
    await page.getByRole("button", { name: "Tüm e-postalardan çık" }).click();
    await expect(page.getByTestId("preferences")).toContainText("Artık bizden e-posta almayacaksınız");
    const reg = await registrationByEmail(s.id, email);
    expect(reg!.marketingConsent).toBe(false);
    expect(reg!.contactConsent).toBe(false);
    await page.getByRole("button", { name: "Yeniden e-posta almak istiyorum" }).click();
    await expect(page.getByTestId("preferences").locator('input[value="reminders"]')).toBeVisible();

    const token = url.split("/abonelik/")[1];
    const res = await request.post(`/api/unsubscribe/${token}`, { form: { "List-Unsubscribe": "One-Click" } });
    expect(res.status()).toBe(200);
    const [pref] = await db.select().from(emailPreferences).where(eq(emailPreferences.emailNormalized, email));
    expect(pref.unsubscribed).toEqual(["all"]);
    // GET never unsubscribes (link scanners), it only opens the page
    const bad = await request.post(`/api/unsubscribe/${token.slice(0, -2)}xx`);
    expect(bad.status()).toBe(404);
  });

  test("geçersiz link açıklama gösterir", async ({ page }) => {
    await page.goto("/abonelik/00000000-0000-0000-0000-000000000000.abc");
    await expect(page.getByRole("heading")).toContainText("Link geçersiz");
  });

  test("alt bilgi şablon sayfasından önizlenir ve düzenlenir", async ({ page }) => {
    const t = await tenant();
    await adminLogin(page);
    await page.goto("/admin/emails");
    await page.locator('main a[href="/admin/emails/edit?kind=footer&lang=tr"]').click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Alt bilgi");
    await expect(page.locator("#tpl-subject")).toHaveCount(0);
    const preview = page.frameLocator('iframe[title="E-posta önizlemesi"]');
    await expect(preview.locator("body")).toContainText("Tüm e-postalardan çık");
    await page.getByRole("button", { name: "HTML" }).click();
    await page.locator("textarea").fill("<p>Bizi takip edin!</p>");
    await expect(preview.locator("body")).toContainText("Bizi takip edin!");
    await expect(preview.locator("body")).toContainText("Tüm e-postalardan çık"); // added back automatically
    await page.getByRole("button", { name: "Kaydet", exact: true }).click();
    await expect(page.getByText("Kaydedildi")).toBeVisible();
    try {
      const s = await createSeminar();
      const email = `ab-${uid()}@e2e.test`;
      await page.goto(`/s/${s.slug}`);
      await fillRegistration(page, { email });
      await submitRegistration(page);
      const [m] = await waitForEmails(email, 1, "confirmation");
      expect(m.htmlContent).toContain("Bizi takip edin!");
      expect(m.htmlContent).toContain("/abonelik/");
    } finally {
      await db.update(tenants).set({ emailTemplates: {} }).where(eq(tenants.id, t.id));
    }
  });

  test("Gönderilen e-postalar ekranı: liste, filtre ve içerik", async ({ page }) => {
    const s = await createSeminar();
    const email = `log-${uid()}@e2e.test`;
    await page.goto(`/s/${s.slug}`);
    await fillRegistration(page, { email, firstName: "Kayıt" });
    await submitRegistration(page);
    await waitForEmails(email, 1, "confirmation");
    await adminLogin(page);
    await page.getByRole("link", { name: "E-postalar" }).click();
    await page.getByRole("link", { name: "Gönderilenler" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Gönderilen e-postalar");
    await page.locator("#f-q").fill(email);
    await page.getByRole("button", { name: "Filtrele" }).click();
    const row = page.locator("tbody tr").filter({ hasText: email });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Kayıt onayı");
    await row.getByRole("link", { name: "Görüntüle" }).click();
    await expect(page.getByText(email)).toBeVisible();
    await expect(page.frameLocator('iframe[title="Gönderilen e-posta"]').locator("body")).toContainText(s.title);
  });
});
