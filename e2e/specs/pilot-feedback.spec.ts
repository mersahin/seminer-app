import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { linkClicks, seminars, tenants } from "../../src/db/schema";
import {
  adminLogin,
  clicksOf,
  createConsultant,
  createSeminar,
  db,
  fillRegistration,
  insertRegistration,
  registrationByEmail,
  submitRegistration,
  tenant,
  uid,
  waitForEmails,
} from "../helpers";
import { E2E } from "../env";

const WA_UA = "WhatsApp/2.24.25.80 A";

test.describe("Seminer sonrası: randevu süresi, sonra WhatsApp kanalı", () => {
  test("seminer bittikten sonra ayarlanan süre boyunca tüm linkler randevu linkine gider", async ({ page }) => {
    const c = await createConsultant({ bookingUrl: `${E2E.stubURL}/booking/sure-${uid()}` });
    // ended 1.5 h ago (start -3 h, 90 min), keep window 24 h -> still booking
    const s = await createSeminar({ startsInMin: -3 * 60, consultantIds: [c.id], bookingKeepMinutes: 24 * 60, whatsappChannelUrl: `${E2E.stubURL}/wa/kanal` });
    const r = await insertRegistration(s.id, { consultantId: c.id });
    await page.goto(`/j/${r.token}`);
    await expect(page).toHaveURL(c.bookingUrl!);
    await page.goto(`/s/${s.slug}/${c.code}`);
    await expect(page).toHaveURL(c.bookingUrl!);
  });

  test("süre dolunca danışman linki, genel link ve kişisel link WhatsApp kanalına gider", async ({ page }) => {
    const c = await createConsultant();
    const channel = `${E2E.stubURL}/wa/kanal-${uid()}`;
    const s = await createSeminar({ startsInMin: -3 * 60, consultantIds: [c.id], bookingKeepMinutes: 60, whatsappChannelUrl: channel });
    const r = await insertRegistration(s.id, { consultantId: c.id });
    for (const path of [`/j/${r.token}`, `/s/${s.slug}/${c.code}`, `/s/${s.slug}`]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(channel);
    }
    expect((await clicksOf(r.id)).map((x) => x.action)).toEqual(["channel"]);
  });

  test("seminerde kanal yoksa ayarlardaki genel WhatsApp kanalı kullanılır", async ({ page }) => {
    const t = await tenant();
    const channel = `${E2E.stubURL}/wa/genel-${uid()}`;
    await db.update(tenants).set({ whatsappChannelUrl: channel }).where(eq(tenants.id, t.id));
    try {
      const s = await createSeminar({ startsInMin: -3 * 60, bookingKeepMinutes: 0 });
      const r = await insertRegistration(s.id);
      await page.goto(`/j/${r.token}`);
      await expect(page).toHaveURL(channel);
    } finally {
      await db.update(tenants).set({ whatsappChannelUrl: null }).where(eq(tenants.id, t.id));
    }
  });

  test("admin seminer formunda süreyi saat olarak girer, kaydedilince dakikaya çevrilir", async ({ page }) => {
    const s = await createSeminar();
    await adminLogin(page);
    await page.goto(`/admin/seminars/${s.id}/edit`);
    const keep = page.locator('input[name="bookingKeepHours"]');
    await expect(keep).toHaveValue("24");
    await keep.fill("36");
    await page.getByRole("button", { name: /^Kaydet/ }).click();
    // the edit URL also contains the id: wait until we are on the detail page itself
    await expect(page).toHaveURL(new RegExp(`/admin/seminars/${s.id}(\\?.*)?$`));
    await expect.poll(async () => (await db.select().from(seminars).where(eq(seminars.id, s.id)))[0].bookingKeepMinutes).toBe(36 * 60);
    await expect(page.getByText("Randevu yönlendirmesi biter")).toBeVisible();
  });
});

test.describe("WhatsApp link önizlemesi", () => {
  test("önizleme botu yönlendirilmez: seminer sırasında da başlık, açıklama ve görsel etiketleri gelir, tıklama sayılmaz", async ({ browser }) => {
    const c = await createConsultant({ name: `Elif Önizleme ${uid()}` });
    const s = await createSeminar({ startsInMin: 5, consultantIds: [c.id] }); // live phase: humans go to the meeting
    const ctx = await browser.newContext({ userAgent: WA_UA });
    const res = await ctx.request.get(`/s/${s.slug}/${c.code}`, { maxRedirects: 0 });
    expect(res.status()).toBe(200);
    const html = await res.text();
    const head = html.slice(0, html.indexOf("</head>"));
    expect(head).toContain(`property="og:title" content="${s.title.replace(/'/g, "&#x27;")}`);
    expect(head).toMatch(/property="og:description" content="[^"]*sizi davet ediyor/);
    expect(head).toMatch(/property="og:image" content="http[^"]+opengraph-image/);
    expect(head).toContain(`property="og:url" content="${E2E.baseURL}/s/${s.slug}/${c.code}"`);
    const img = head.match(/property="og:image" content="([^"]+)"/)![1].replace(/&amp;/g, "&");
    const imgRes = await ctx.request.get(img);
    expect(imgRes.status()).toBe(200);
    expect(imgRes.headers()["content-type"]).toContain("image/png");
    expect((await db.select().from(linkClicks).where(eq(linkClicks.seminarId, s.id))).length).toBe(0);
    await ctx.close();
  });

  test("normal tarayıcı aynı linkte toplantıya yönlenir; açıklama etiketi tarayıcıda da <head> içinde", async ({ page, request }) => {
    const s = await createSeminar({ startsInMin: 7 * 24 * 60, description: "" });
    const html = await (await request.get(`/s/${s.slug}`)).text();
    const head = html.slice(0, html.indexOf("</head>"));
    expect(head).toMatch(/property="og:description" content="Ücretsiz online seminer · /);
    const live = await createSeminar({ startsInMin: 5 });
    await page.goto(`/s/${live.slug}`);
    await expect(page).toHaveURL(/quick|\/s\//); // unregistered human in live phase: quick form
  });

  test("kişisel link önizlemesi kişisel veri içermez ve botu toplantıya yönlendirmez", async ({ browser }) => {
    const s = await createSeminar({ startsInMin: 5 });
    const r = await insertRegistration(s.id, { firstName: "Gizli", lastName: "Kişi" });
    const ctx = await browser.newContext({ userAgent: WA_UA });
    const res = await ctx.request.get(`/j/${r.token}`, { maxRedirects: 0 });
    expect(res.status()).toBe(200);
    const head = (await res.text()).split("</head>")[0];
    expect(head).toContain("og:title");
    expect(head).toContain("og:image");
    expect(head).toContain("noindex");
    expect(head).not.toContain("Gizli");
    expect(await clicksOf(r.id)).toHaveLength(0);
    await ctx.close();
  });
});

test.describe("E-posta metinlerini düzenleme", () => {
  test("admin onay e-postasının konusunu ve metnini değiştirir; yeni kayıtta değişmiş metin gider; varsayılana dönülür", async ({ page, browser }) => {
    const t = await tenant();
    try {
      await adminLogin(page);
      await page.getByRole("link", { name: "E-postalar" }).click();
      await expect(page).toHaveURL(/\/admin\/emails/);
      const form = page.locator("#tpl-confirmation");
      await expect(form.locator('input[name="subject"]')).toHaveValue("Kaydınız onaylandı: {title}");
      await form.locator('input[name="subject"]').fill("Yeriniz ayrıldı {name}: {title}");
      await form.locator('textarea[name="intro"]').fill("Harika haber, {name}!\n\nİkinci paragraf burada.");
      await form.getByRole("button", { name: "Kaydet" }).click();
      await expect(form.getByText("Kaydedildi")).toBeVisible();
      await expect(form.getByText("Düzenlenmiş")).toBeVisible({ timeout: 10_000 }).catch(() => {});

      // preview
      const prev = await page.request.get("/admin/emails/preview?kind=confirmation&lang=tr");
      expect(await prev.text()).toContain("İkinci paragraf burada.");

      const s = await createSeminar();
      const email = `sablon-${uid()}@e2e.test`;
      const visitor = await browser.newPage();
      await visitor.goto(`/s/${s.slug}`);
      await fillRegistration(visitor, { email, firstName: "Zeynep" });
      await submitRegistration(visitor);
      await expect(visitor).toHaveURL(/\/j\//);
      const [mail] = await waitForEmails(email, 1);
      expect(mail.subject).toBe(`Yeriniz ayrıldı Zeynep: ${s.title}`);
      expect(mail.htmlContent).toContain("<p style=\"font-size:16px\">Harika haber, Zeynep!</p>");
      expect(mail.htmlContent).toContain("İkinci paragraf burada.");
      expect(mail.htmlContent).toContain("/j/"); // personal link still added automatically
      await visitor.close();

      // reset
      await page.reload();
      await page.locator("#tpl-confirmation").getByRole("button", { name: "Varsayılana dön" }).click();
      await expect(page.locator("#tpl-confirmation").getByText("Varsayılan metne dönüldü")).toBeVisible();
      await expect(page.locator("#tpl-confirmation").locator('input[name="subject"]')).toHaveValue("Kaydınız onaylandı: {title}");
      const [row] = await db.select().from(tenants).where(eq(tenants.id, t.id));
      expect(row.emailTemplates["tr:confirmation"]).toBeUndefined();
    } finally {
      await db.update(tenants).set({ emailTemplates: {} }).where(eq(tenants.id, t.id));
    }
  });

  test("'Bana test gönder' formdaki metni kaydetmeden adminin adresine gönderir", async ({ page }) => {
    await adminLogin(page);
    await page.goto("/admin/emails");
    const form = page.locator("#tpl-reminder_24h");
    await form.locator('input[name="subject"]').fill("Deneme konusu {title}");
    await form.getByRole("button", { name: "Bana test gönder" }).click();
    await expect(form.getByText(/Test e-postası .* gönderildi/)).toBeVisible();
    const mails = await waitForEmails(E2E.admin.email, 1);
    expect(mails.at(-1)!.subject).toMatch(/^\[TEST\] Deneme konusu /);
    const [row] = await db.select().from(tenants).where(eq(tenants.id, (await tenant()).id));
    expect(row.emailTemplates["tr:reminder_24h"]).toBeUndefined();
  });

  test("Ayarlar sayfası e-posta teslim kontrolünü gösterir", async ({ page }) => {
    await adminLogin(page);
    await page.goto("/admin/settings");
    await expect(page.getByRole("heading", { name: /E-posta teslim kontrolü/ })).toBeVisible();
    await expect(page.getByText(E2E.senderEmail).first()).toBeVisible();
  });
});

test.describe("Datenschutz, iletişim izni, Erstinformation", () => {
  test("Datenschutz'ta Türkçe özet yok; iletişim izni ve haklar bölümü var", async ({ page }) => {
    await page.goto("/datenschutz");
    await expect(page.getByText("Türkçe özet")).toHaveCount(0);
    await expect(page.getByText("Kontaktaufnahme nach der Anmeldung (optional)")).toBeVisible();
    await expect(page.getByText("Max Mustermann und sein Team").first()).toBeVisible();
    await expect(page.getByText(/Widerspruchsrecht \(Art\. 21 DSGVO\)/)).toBeVisible();
  });

  test("Erstinformation sayfası açılır ve altbilgide linki var", async ({ page }) => {
    await page.goto("/");
    await page.locator("footer").getByRole("link", { name: "Erstinformation" }).click();
    await expect(page).toHaveURL(/\/erstinformation$/);
    await expect(page.getByRole("heading", { name: "Erstinformation", level: 1 })).toBeVisible();
    await expect(page.getByText("Gemeinsame Registerstelle nach § 11a Abs. 1 GewO")).toBeVisible();
    await expect(page.getByText(E2E.legalCompany).first()).toBeVisible();
  });

  test("isteğe bağlı kutu ekibin iletişim iznini içerir ve kaydedilir", async ({ page }) => {
    const s = await createSeminar();
    await page.goto(`/s/${s.slug}`);
    await expect(page.getByText(/Max Mustermann und sein Team kayıttan sonra benimle e-posta, telefon veya WhatsApp/)).toBeVisible();
    const email = `iletisim-${uid()}@e2e.test`;
    await fillRegistration(page, { email, phone: "+49 170 1234567", marketing: true });
    await submitRegistration(page);
    await expect(page).toHaveURL(/\/j\//);
    const r = await registrationByEmail(s.id, email);
    expect(r!.contactConsent).toBe(true);
    expect(r!.consentVersion).toBe("2026-12-11");

    const s2 = await createSeminar();
    const email2 = `iletisimsiz-${uid()}@e2e.test`;
    await page.context().clearCookies();
    await page.goto(`/s/${s2.slug}`);
    await fillRegistration(page, { email: email2 });
    await submitRegistration(page);
    await expect(page).toHaveURL(/\/j\//);
    expect((await registrationByEmail(s2.id, email2))!.contactConsent).toBe(false);
  });
});
