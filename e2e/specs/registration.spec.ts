import { expect, test } from "@playwright/test";
import {
  BRAND_FORBIDDEN,
  createConsultant,
  createSeminar,
  emailRowsOf,
  fillRegistration,
  icsOf,
  inbox,
  registrationByEmail,
  registrationsOf,
  submitRegistration,
  uid,
  unfoldIcs,
  waitForEmails,
} from "../helpers";
import { E2E } from "../env";

test.describe("Kayıt formu", () => {
  test("danışman linkiyle kayıt: kişi o danışmana yazılır, kişisel link ve onay e-postası (.ics) gelir", async ({ page }) => {
    const c = await createConsultant({ name: "Elif Danışman" });
    const s = await createSeminar({ consultantIds: [c.id] });
    const email = `danisman-linki-${uid()}@e2e.test`;

    await page.goto(`/s/${s.slug}/${c.code}`);
    await expect(page.getByRole("heading", { name: s.title })).toBeVisible();
    await expect(page.getByText("Elif Danışman").first()).toBeVisible();
    await fillRegistration(page, { email, phone: "+49 170 1234567" });
    await submitRegistration(page);

    await expect(page).toHaveURL(/\/j\/[a-z0-9]+\?welcome=1$/);
    await expect(page.getByText("Kaydınız tamamlandı!")).toBeVisible();

    const r = await registrationByEmail(s.id, email);
    expect(r).not.toBeNull();
    expect(r!.consultantId).toBe(c.id);
    expect(r!.source).toBe("consultant_link");
    expect(r!.phone).toBe("+491701234567"); // stored normalised (E.164)
    expect(r!.consentPrivacyAt).toBeTruthy();
    expect(r!.consentVersion).toBeTruthy();
    expect(r!.timezone).toBe("Europe/Berlin");
    expect(page.url()).toContain(`/j/${r!.token}`);

    // Confirmation email: subject, brand, personal link, Impressum, ICS.
    const [mail] = await waitForEmails(email, 1, "confirmation");
    expect(mail.subject).toBe(`Kaydınız onaylandı: ${s.title}`);
    expect(mail.sender).toEqual({ name: E2E.brand, email: E2E.senderEmail });
    expect(mail.to[0]).toEqual({ email, name: "Ayşe Yılmaz" });
    const link = `${E2E.baseURL}/j/${r!.token}`;
    expect(mail.htmlContent).toContain(`href="${link}"`);
    expect(mail.textContent).toContain(link);
    expect(mail.htmlContent).toContain("Merhaba Ayşe");
    expect(mail.htmlContent).toContain(`${E2E.baseURL}/impressum`);
    expect(mail.htmlContent).toContain(`${E2E.baseURL}/datenschutz`);
    expect(mail.htmlContent).not.toContain(s.meetingUrl); // never the raw meeting URL
    expect(mail.htmlContent).not.toMatch(BRAND_FORBIDDEN);
    expect(mail.tags).toEqual(expect.arrayContaining(["confirmation", `seminar:${s.slug}`]));

    const ics = unfoldIcs(icsOf(mail)!);
    const startMin = new Date(Math.floor(s.startsAt.getTime() / 60_000) * 60_000);
    const start = startMin.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain(`SUMMARY:${s.title}`);
    expect(ics).toContain(`DTSTART:${start}`);
    expect(ics).toContain("DURATION:PT90M");
    expect(ics).toContain(`URL:${link}`);
    expect(ics).toContain(`LOCATION:${link}`);
    expect(ics).toContain("BEGIN:VALARM");
    expect(ics).not.toContain(s.meetingUrl);
    expect(ics).not.toMatch(BRAND_FORBIDDEN);

    const rows = await emailRowsOf(r!.id);
    expect(rows.map((x) => [x.kind, x.status])).toEqual([["confirmation", "sent"]]);
  });

  test("genel (havuz) linkiyle kayıt: kişi havuza düşer ve bir danışmana atanır", async ({ page }) => {
    const a = await createConsultant();
    const s = await createSeminar({ consultantIds: [a.id] });
    const email = `havuz-${uid()}@e2e.test`;
    await page.goto(`/s/${s.slug}`);
    await fillRegistration(page, { email });
    await submitRegistration(page);
    await expect(page.getByText("Kaydınız tamamlandı!")).toBeVisible();
    const r = await registrationByEmail(s.id, email);
    expect(r!.source).toBe("pool");
    expect(r!.consultantId).toBe(a.id);
  });

  test("aynı e-postayla ikinci kayıt: 'zaten kayıtlısınız' der, çift kayıt oluşmaz, link tekrar gönderilir", async ({ page, browser }) => {
    const s = await createSeminar();
    const email = `cift-${uid()}@e2e.test`;
    await page.goto(`/s/${s.slug}`);
    await fillRegistration(page, { email });
    await submitRegistration(page);
    await expect(page.getByText("Kaydınız tamamlandı!")).toBeVisible();
    await waitForEmails(email, 1, "confirmation");

    // Fresh browser (no cookie), different letter case.
    const ctx = await browser.newContext();
    const p2 = await ctx.newPage();
    await p2.goto(`/s/${s.slug}`);
    await fillRegistration(p2, { email: email.toUpperCase(), firstName: "Başka" });
    await submitRegistration(p2);
    await expect(p2.getByRole("heading", { name: "Zaten kayıtlısınız" })).toBeVisible();
    await expect(p2.getByText("Kişisel katılım linkinizi tekrar")).toBeVisible();
    await ctx.close();

    expect((await registrationsOf(s.id)).filter((r) => r.emailNormalized === email)).toHaveLength(1);
    // Resend is throttled to once per 5 minutes; the confirmation was just sent, so no second mail yet.
    const mails = await inbox(email);
    expect(mails.filter((m) => m.tags.includes("confirmation"))).toHaveLength(1);
  });

  test("zorunlu alanlar ve gizlilik onayı olmadan kayıt olmaz", async ({ page }) => {
    const s = await createSeminar();
    await page.goto(`/s/${s.slug}`);
    await submitRegistration(page);
    await expect(page.getByText("Bu alan zorunludur").first()).toBeVisible();
    await expect(page.getByText("Devam etmek için gizlilik onayı gereklidir")).toBeVisible();

    const email = `onaysiz-${uid()}@e2e.test`;
    await fillRegistration(page, { email, consent: false });
    await submitRegistration(page);
    await expect(page.getByText("Devam etmek için gizlilik onayı gereklidir")).toBeVisible();
    expect(await registrationByEmail(s.id, email)).toBeNull();

    await page.locator("#email").fill("gecersiz-adres");
    await page.locator('input[name="consent"]').check();
    await submitRegistration(page);
    await expect(page.getByText(/geçerli bir e-posta/i)).toBeVisible();
    expect(await registrationsOf(s.id)).toHaveLength(0);
  });

  test("bot tuzağı (gizli alan) doluysa kayıt saklanmaz", async ({ page }) => {
    const s = await createSeminar();
    const email = `bot-${uid()}@e2e.test`;
    await page.goto(`/s/${s.slug}`);
    await fillRegistration(page, { email });
    await page.locator('input[name="_website"]').fill("http://spam.example", { force: true });
    await submitRegistration(page);
    await page.waitForTimeout(1500);
    expect(await registrationByEmail(s.id, email)).toBeNull();
    expect(await inbox(email)).toHaveLength(0);
  });

  test("taslak seminerin linki açılmaz, bilinmeyen danışman kodu genel linke döner", async ({ page }) => {
    const draft = await createSeminar({ status: "draft" });
    const res = await page.goto(`/s/${draft.slug}`);
    expect(res?.status()).toBe(404);

    const s = await createSeminar();
    await page.goto(`/s/${s.slug}/yok-boyle-kod`);
    await expect(page).toHaveURL(new RegExp(`/s/${s.slug}$`));
  });

  test("seminere özel form alanları (zorunlu seçim) kaydedilir", async ({ page }) => {
    const s = await createSeminar({
      formFields: [{ key: "sehir", label: "Yaşadığınız şehir", type: "select", required: true, options: ["Berlin", "Köln"] }],
    });
    const email = `alan-${uid()}@e2e.test`;
    await page.goto(`/s/${s.slug}`);
    await fillRegistration(page, { email });
    await submitRegistration(page);
    await expect(page.getByText("Bu alan zorunludur")).toBeVisible();
    await page.locator("#f_sehir").selectOption("Köln");
    await submitRegistration(page);
    await expect(page.getByText("Kaydınız tamamlandı!")).toBeVisible();
    expect((await registrationByEmail(s.id, email))!.answers).toEqual({ sehir: "Köln" });
  });

  test("Almanca seminer: form ve onay e-postası Almanca", async ({ page }) => {
    const s = await createSeminar({ locale: "de", title: `Immobilien in Deutschland ${uid()}` });
    const email = `de-${uid()}@e2e.test`;
    await page.goto(`/s/${s.slug}`);
    await fillRegistration(page, { email, firstName: "Jonas", lastName: "Weber" });
    await submitRegistration(page);
    await expect(page.getByText("Anmeldung erfolgreich!")).toBeVisible();
    const [mail] = await waitForEmails(email, 1, "confirmation");
    expect(mail.subject).toBe(`Anmeldung bestätigt: ${s.title}`);
    expect(mail.htmlContent).toContain("Deutsche Zeit");
  });
});

test.describe("Kayıt formu: girilenler kaybolmaz", () => {
  test("sunucu hatası ve sayfa yenilemede bilgiler geri gelir; başarılı kayıttan sonra temizlenir", async ({ page }) => {
    const s = await createSeminar({ formFields: [{ key: "sehir", label: "Şehir", type: "text", required: false }] });
    const email = `taslak-${uid()}@e2e.test`;
    await page.goto(`/s/${s.slug}`);
    await fillRegistration(page, { email, firstName: "Kader", lastName: "Sabır", phone: "0176 1234567", marketing: true });
    await page.locator("#f_sehir, [name='f_sehir'], [name='sehir']").first().fill("Köln");
    await page.route(`**/s/${s.slug}`, (r) => (r.request().method() === "POST" ? r.fulfill({ status: 500, body: "boom" }) : r.continue()));
    await submitRegistration(page);
    await page.waitForTimeout(500);
    await page.unroute(`**/s/${s.slug}`);
    await page.reload();
    await expect(page.getByText("Kaydedilmemiş son girdileriniz geri yüklendi")).toBeVisible();
    await expect(page.locator("#firstName")).toHaveValue("Kader");
    await expect(page.locator("#lastName")).toHaveValue("Sabır");
    await expect(page.locator("#email")).toHaveValue(email);
    await expect(page.locator('input[name="updates"]')).toBeChecked();
    await expect(page.locator('input[name="consent"]')).toBeChecked();
    await submitRegistration(page);
    await expect(page).toHaveURL(/\/j\//);
    expect(await registrationByEmail(s.id, email)).toBeTruthy();
    // the /j page removed the draft from this tab
    expect(await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith("form-draft:reg:")))).toEqual([]);
  });
});
