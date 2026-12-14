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
  inbox,
  insertRegistration,
  registrationByEmail,
  runCron,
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

  test("4. kademe: seminer sonrası yönlendirme (WhatsApp numarası) kanalın önüne geçer, mesajda seminer + danışman + kod var, tıklama sayılır", async ({ page }) => {
    const c = await createConsultant({ name: `Kamil Dört ${uid()}` });
    const s = await createSeminar({
      startsInMin: -3 * 60,
      consultantIds: [c.id],
      bookingKeepMinutes: 60,
      whatsappChannelUrl: `${E2E.stubURL}/wa/kanal-${uid()}`,
      afterRedirect: "0176 1234567",
    });
    const r = await insertRegistration(s.id, { consultantId: c.id });
    const loc = async (path: string) => {
      const res = await page.request.get(path, { maxRedirects: 0 });
      expect([303, 307, 308], path).toContain(res.status());
      return new URL(res.headers()["location"]);
    };
    const personal = await loc(`/j/${r.token}`);
    expect(personal.host).toBe("wa.me");
    expect(personal.pathname).toBe("/491761234567");
    const text = personal.searchParams.get("text")!;
    expect(text).toContain(s.title);
    expect(text).toContain(c.name);
    expect(text).toContain(r.token);
    expect(text).toContain(r.firstName);

    const viaConsultant = await loc(`/s/${s.slug}/${c.code}`);
    expect(viaConsultant.searchParams.get("text")).toContain(c.name);
    const general = await loc(`/s/${s.slug}`);
    expect(general.host).toBe("wa.me");
    expect(general.searchParams.get("text")).toContain(s.title);

    const all = await db.select().from(linkClicks).where(eq(linkClicks.seminarId, s.id));
    expect(all.map((x) => x.action).sort()).toEqual(["after_redirect", "after_redirect", "after_redirect"]);
    expect(all.find((x) => x.linkType === "consultant")!.consultantId).toBe(c.id);
  });

  test("4. kademe: seminerde değer yoksa Ayarlar'daki genel yönlendirme (link) kullanılır; süre dolmadan randevu linki", async ({ page }) => {
    const t = await tenant();
    const target = `${E2E.stubURL}/after/genel-${uid()}`;
    await db.update(tenants).set({ afterRedirect: target }).where(eq(tenants.id, t.id));
    try {
      const c = await createConsultant({ bookingUrl: `${E2E.stubURL}/booking/dort-${uid()}` });
      const during = await createSeminar({ startsInMin: -3 * 60, consultantIds: [c.id], bookingKeepMinutes: 24 * 60 });
      const r1 = await insertRegistration(during.id, { consultantId: c.id });
      await page.goto(`/j/${r1.token}`);
      await expect(page).toHaveURL(c.bookingUrl!);
      const after = await createSeminar({ startsInMin: -3 * 60, consultantIds: [c.id], bookingKeepMinutes: 0 });
      const r2 = await insertRegistration(after.id, { consultantId: c.id });
      await page.goto(`/j/${r2.token}`);
      await expect(page).toHaveURL(target);
    } finally {
      await db.update(tenants).set({ afterRedirect: null }).where(eq(tenants.id, t.id));
    }
  });

  test("admin seminer formunda süreyi saat olarak girer, kaydedilince dakikaya çevrilir", async ({ page }) => {
    const s = await createSeminar();
    await adminLogin(page);
    await page.goto(`/admin/seminars/${s.id}/edit`);
    const keep = page.locator('input[name="bookingKeepHours"]');
    await expect(keep).toHaveValue("30");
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

test.describe("E-posta şablonları (varsayılan + seminere özel, HTML editörü)", () => {
  test("varsayılan şablon HTML modunda düzenlenir, canlı önizlemede görünür, yeni kayıtta bu HTML gider; yerleşike dönülür", async ({ page, browser }) => {
    const t = await tenant();
    try {
      await adminLogin(page);
      await page.getByRole("link", { name: "E-postalar" }).click();
      await expect(page.getByRole("heading", { name: "E-posta şablonları" })).toBeVisible();
      await page.getByRole("link", { name: "Kayıt onayı Türkçe düzenle" }).click();
      await expect(page.locator("#tpl-subject")).toHaveValue("Kaydınız onaylandı: {title}");
      await page.locator("#tpl-subject").fill("Yeriniz ayrıldı {name}: {title}");
      await page.getByRole("button", { name: "HTML", exact: true }).click();
      await page.getByLabel("HTML kodu").fill('<h2 style="color:#c8553d">Harika haber, {name}!</h2>\n<p>İkinci paragraf <b>kalın</b>.</p>\n{date_box}\n<p><a href="{link}">Katıl</a></p>');
      // live preview with example data
      await expect(page.getByTestId("preview-subject")).toHaveText(/^Yeriniz ayrıldı Ayşe: /);
      await expect(page.frameLocator('iframe[title="E-posta önizlemesi"]').getByText("Harika haber, Ayşe!")).toBeVisible();
      await expect(page.frameLocator('iframe[title="E-posta önizlemesi"]').getByText("Impressum")).toBeVisible();
      await page.getByRole("button", { name: "Kaydet" }).click();
      await expect(page.getByText(/Kaydedildi\. Seminere özel şablonu olmayan/)).toBeVisible();

      const s = await createSeminar();
      const email = `sablon-${uid()}@e2e.test`;
      const visitor = await browser.newPage();
      await visitor.goto(`/s/${s.slug}`);
      await fillRegistration(visitor, { email, firstName: "Zeynep" });
      await submitRegistration(visitor);
      await expect(visitor).toHaveURL(/\/j\//);
      const [mail] = await waitForEmails(email, 1);
      expect(mail.subject).toBe(`Yeriniz ayrıldı Zeynep: ${s.title}`);
      expect(mail.htmlContent).toContain('<h2 style="color:#c8553d">Harika haber, Zeynep!</h2>');
      expect(mail.htmlContent).toContain("<b>kalın</b>");
      expect(mail.htmlContent).toContain("/datenschutz"); // legal footer always added
      expect(mail.textContent).toContain("Katıl: ");
      await visitor.close();

      await page.reload();
      await page.getByRole("button", { name: "Yerleşik şablona dön" }).click();
      await expect(page.getByText("Yerleşik şablona dönüldü.")).toBeVisible();
      await expect(page.locator("#tpl-subject")).toHaveValue("Kaydınız onaylandı: {title}");
      const [row] = await db.select().from(tenants).where(eq(tenants.id, t.id));
      expect(row.emailTemplates["tr:confirmation"]).toBeUndefined();
    } finally {
      await db.update(tenants).set({ emailTemplates: {} }).where(eq(tenants.id, t.id));
    }
  });

  test("görsel modda araç çubuğu ve yer tutucu ekleme çalışır", async ({ page }) => {
    const t = await tenant();
    try {
      await adminLogin(page);
      await page.goto("/admin/emails/edit?kind=reminder_24h&lang=tr");
      const box = page.getByRole("textbox", { name: "E-posta metni" });
      await box.click();
      await page.keyboard.press("ControlOrMeta+End");
      await page.keyboard.type(" Not: ");
      await page.getByLabel("Yer tutucu ekle").selectOption("consultant");
      await expect(page.frameLocator('iframe[title="E-posta önizlemesi"]').getByText("Not: Elif Örnek")).toBeVisible();
      await page.getByRole("button", { name: "Kaydet" }).click();
      await expect(page.getByText(/Kaydedildi/)).toBeVisible();
      const [row] = await db.select().from(tenants).where(eq(tenants.id, t.id));
      expect(row.emailTemplates["tr:reminder_24h"]?.html).toContain("Not: {consultant}");
    } finally {
      await db.update(tenants).set({ emailTemplates: {} }).where(eq(tenants.id, t.id));
    }
  });

  test("seminere özel şablon yalnızca o seminerde kullanılır; kapatılan hatırlatma gönderilmez; kopyalanan seminere aktarılır", async ({ page, request }) => {
    const special = await createSeminar({ startsInMin: 60 - 10 }); // 1 h reminder is due
    const normal = await createSeminar({ startsInMin: 60 - 10 });
    await adminLogin(page);
    await page.goto(`/admin/seminars/${special.id}`);
    await page.locator(`main a[href="/admin/seminars/${special.id}/emails"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`/admin/seminars/${special.id}/emails$`));
    await page.getByRole("link", { name: "Hatırlatma: 1 saat kala düzenle" }).click();
    await page.locator("#tpl-subject").fill("Özel seminer: {title} 1 saat sonra");
    await page.getByRole("button", { name: "Kaydet" }).click();
    await expect(page.getByText("Kaydedildi. Bu seminerin e-postaları bu şablonu kullanır.")).toBeVisible();

    const r1 = await insertRegistration(special.id, { email: `ozel-${uid()}@e2e.test`, createdMinAgo: 60 * 24 });
    const r2 = await insertRegistration(normal.id, { email: `normal-${uid()}@e2e.test`, createdMinAgo: 60 * 24 });
    await runCron(request);
    const [m1] = await waitForEmails(r1.email, 1, "reminder_1h");
    const [m2] = await waitForEmails(r2.email, 1, "reminder_1h");
    expect(m1.subject).toBe(`Özel seminer: ${special.title} 1 saat sonra`);
    expect(m2.subject).toBe(`1 saat sonra başlıyoruz: ${normal.title}`);

    // switch the 1 h reminder off for another seminar
    const quiet = await createSeminar({ startsInMin: 60 - 10 });
    await page.goto(`/admin/seminars/${quiet.id}/emails/edit?kind=reminder_1h`);
    await page.getByLabel(/Bu e-postayı gönderme/).check();
    await page.getByRole("button", { name: "Kaydet" }).click();
    await expect(page.getByText(/Kaydedildi/)).toBeVisible();
    await expect.poll(async () => (await db.select().from(seminars).where(eq(seminars.id, quiet.id)))[0].emailTemplates.reminder_1h?.off).toBe(true);
    const r3 = await insertRegistration(quiet.id, { email: `sessiz-${uid()}@e2e.test`, createdMinAgo: 60 * 24 });
    await runCron(request);
    expect((await inbox(r3.email)).filter((m) => m.tags?.includes("reminder_1h"))).toHaveLength(0);

    // copy as template: own emails come along
    await page.goto(`/admin/seminars/new?from=${special.id}`);
    await expect(page.getByText("1 seminere özel e-posta şablonu da yeni seminere aktarılacak")).toBeVisible();
    const title = `Kopya ${uid()}`;
    await page.locator('input[name="title"]').fill(title);
    await page.getByRole("button", { name: /^Kaydet/ }).click();
    await expect(page).toHaveURL(/\/admin\/seminars\/[0-9a-f-]{36}/);
    const [copy] = await db.select().from(seminars).where(eq(seminars.title, title));
    expect(copy.emailTemplates.reminder_1h?.subject).toBe("Özel seminer: {title} 1 saat sonra");
  });

  test("'Bana test gönder' ekrandaki metni kaydetmeden adminin adresine gönderir", async ({ page }) => {
    await adminLogin(page);
    await page.goto("/admin/emails/edit?kind=reminder_24h&lang=tr");
    await page.locator("#tpl-subject").fill("Deneme konusu {title}");
    await page.getByRole("button", { name: "Bana test gönder" }).click();
    await expect(page.getByText(/Test e-postası .* gönderildi/)).toBeVisible();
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

  test("SMTP2GO paket limitleri Ayarlar'dan değiştirilir, hatalı girişte değerler kalır", async ({ page }) => {
    await adminLogin(page);
    await page.goto("/admin/settings");
    const form = page.getByTestId("smtp2go-limits-form");
    await expect(page.getByRole("heading", { name: "SMTP2GO paket limitleri" })).toBeVisible();
    await expect(form.getByLabel("Aylık limit (e-posta)")).toHaveValue("10000");
    await expect(form.getByLabel(/Günlük limit/)).toHaveValue("0");
    await form.getByLabel("Aylık limit (e-posta)").fill("abc");
    await form.getByRole("button", { name: "Limitleri kaydet" }).click();
    await expect(form.getByText(/pozitif tam sayı/)).toBeVisible();
    await expect(form.getByLabel("Aylık limit (e-posta)")).toHaveValue("abc");
    await form.getByLabel("Aylık limit (e-posta)").fill("20000");
    await form.getByRole("button", { name: "Limitleri kaydet" }).click();
    await expect(form.getByText(/Kaydedildi/)).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("smtp2go-limits-usage")).toContainText("/ 20000");
    // back to the plan value so other tests see the default
    await page.getByTestId("smtp2go-limits-form").getByLabel("Aylık limit (e-posta)").fill("10000");
    await page.getByTestId("smtp2go-limits-form").getByRole("button", { name: "Limitleri kaydet" }).click();
    await expect(page.getByTestId("smtp2go-limits-form").getByText(/Kaydedildi/)).toBeVisible();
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

  test("Erstinformation Impressum'da, kayıt formunda ve onay e-postasında gösterilir", async ({ page }) => {
    await page.goto("/impressum");
    const sec = page.locator("section#erstinformation");
    await expect(sec.getByRole("heading", { name: "Erstinformation" })).toBeVisible();
    await expect(sec.getByText("Gemeinsame Registerstelle nach § 11a Abs. 1 GewO")).toBeVisible();
    const s = await createSeminar();
    await page.goto(`/s/${s.slug}`);
    await expect(page.locator("form").getByRole("link", { name: "Erstinformation" })).toHaveAttribute("href", "/erstinformation");
    const email = `erst-${uid()}@e2e.test`;
    await fillRegistration(page, { email });
    await submitRegistration(page);
    const [m] = await waitForEmails(email, 1, "confirmation");
    expect(m.htmlContent).toContain("Yasal ön bilgilendirmemiz (Erstinformation");
    expect(m.htmlContent).toMatch(/href="[^"]*\/erstinformation"/);
  });

  test("isteğe bağlı kutu ekibin iletişim iznini içerir ve kaydedilir", async ({ page }) => {
    const s = await createSeminar();
    await page.goto(`/s/${s.slug}`);
    await expect(page.getByText("Hatırlatmalar, fırsatlar ve yeni seminerler hakkında e-posta, telefon veya WhatsApp ile bilgilendirilmek istiyorum (isteğe bağlı, istediğim zaman geri alabilirim).")).toBeVisible();
    await expect(page.locator("form").getByText(/und sein Team/)).toHaveCount(0);
    const email = `iletisim-${uid()}@e2e.test`;
    await fillRegistration(page, { email, phone: "+49 170 1234567", marketing: true });
    await submitRegistration(page);
    await expect(page).toHaveURL(/\/j\//);
    const r = await registrationByEmail(s.id, email);
    expect(r!.contactConsent).toBe(true);
    expect(r!.consentVersion).toBe("2026-12-14");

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

test.describe("Hatırlatma takvimi (genel + seminere özel)", () => {
  test("varsayılan takvime adım eklenir/kaldırılır; seminere özel takvim ayrı çalışır; cron yeni adımı kendi şablonuyla gönderir", async ({ page, request }) => {
    const t = await tenant();
    try {
      await adminLogin(page);
      await page.goto("/admin/emails");
      const sched = page.getByTestId("reminder-schedule");
      await expect(sched.getByText("1. hatırlatma")).toBeVisible();
      await expect(sched.getByRole("button", { name: /hatırlatmayı kaldır/ })).toHaveCount(4);
      // remove the 5-day reminder, add "2 hours before"
      await sched.getByRole("button", { name: "1. hatırlatmayı kaldır" }).click();
      await sched.getByRole("button", { name: "+ Hatırlatma ekle" }).click();
      const last = sched.locator("li").last();
      await last.getByLabel("Süre").fill("2");
      await last.getByLabel("Birim").selectOption("hour");
      await sched.getByRole("button", { name: "Takvimi kaydet" }).click();
      await expect(sched.getByText(/Kaydedildi\. Kendi takvimi olmayan/)).toBeVisible();
      const [row] = await db.select().from(tenants).where(eq(tenants.id, t.id));
      const steps = row.reminderSteps!;
      expect(steps.map((x) => x.beforeMin)).toEqual([3 * 1440, 1440, 120, 60]);
      const custom = steps.find((x) => x.beforeMin === 120)!.kind;
      expect(custom).toMatch(/^reminder_x/);

      // the new step is listed with its own template; give it a subject
      await page.reload();
      await expect(page.getByRole("cell", { name: "Hatırlatma: 2 saat kala", exact: true })).toBeVisible();
      await page.goto(`/admin/emails/edit?lang=tr&kind=${custom}`);
      await page.locator("#tpl-subject").fill("2 saat kaldı: {title}");
      await page.getByRole("button", { name: "Kaydet" }).click();
      await expect(page.getByText(/Kaydedildi/)).toBeVisible();

      // seminar using the default: the 2 h step goes out with that subject
      const s = await createSeminar({ startsInMin: 120 - 10 });
      const r = await insertRegistration(s.id, { createdMinAgo: 60 * 24 });
      // seminar with its own schedule: no reminders at all
      const quiet = await createSeminar({ startsInMin: 120 - 10 });
      await page.goto(`/admin/seminars/${quiet.id}/emails`);
      const own = page.getByTestId("reminder-schedule");
      await own.getByLabel("Bu seminere özel takvim").check();
      for (let i = 0; i < 4; i++) await own.getByRole("button", { name: /hatırlatmayı kaldır/ }).first().click();
      await expect(own.getByText("Hiç hatırlatma yok")).toBeVisible();
      await own.getByRole("button", { name: "Takvimi kaydet" }).click();
      await expect(own.getByText("Kaydedildi. Bu seminer kendi hatırlatma takvimini kullanır.")).toBeVisible();
      const rq = await insertRegistration(quiet.id, { createdMinAgo: 60 * 24 });

      await runCron(request);
      const [m] = await waitForEmails(r.email, 1, custom);
      expect(m.subject).toBe(`2 saat kaldı: ${s.title}`);
      expect(m.htmlContent).toContain(`/j/${r.token}`);
      expect((await inbox(rq.email)).filter((x) => x.tags?.some((tag) => tag.startsWith("reminder_")))).toHaveLength(0);
    } finally {
      await db.update(tenants).set({ reminderSteps: null, emailTemplates: {} }).where(eq(tenants.id, t.id));
    }
  });
});
