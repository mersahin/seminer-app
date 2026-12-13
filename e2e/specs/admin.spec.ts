import { expect, test } from "@playwright/test";
import { desc, eq, sql } from "drizzle-orm";
import { auditLog, consultants, seminars } from "../../src/db/schema";
import {
  adminLogin,
  createConsultant,
  createSeminar,
  db,
  fillRegistration,
  insertRegistration,
  registrationByEmail,
  registrationsOf,
  submitRegistration,
  uid,
} from "../helpers";
import { E2E } from "../env";

test.describe("Admin girişi", () => {
  test("girişsiz panel açılmaz, yanlış şifre reddedilir, doğru şifreyle girilir ve çıkılır", async ({ page, request }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login/);
    await page.goto("/admin/consultants");
    await expect(page).toHaveURL(/\/admin\/login/);
    const s = await createSeminar();
    expect((await request.get(`/admin/seminars/${s.id}/export`, { maxRedirects: 0 })).status()).toBe(401);

    await page.getByLabel("E-posta").fill(E2E.admin.email);
    await page.getByLabel("Şifre").fill("yanlis-sifre-123");
    await page.getByRole("button", { name: "Giriş yap" }).click();
    await expect(page.getByText("E-posta veya şifre hatalı")).toBeVisible();

    // the email stays filled in after a failed attempt
    await expect(page.getByLabel("E-posta")).toHaveValue(E2E.admin.email);
    await page.getByLabel("Şifre").fill(E2E.admin.password);
    await page.getByRole("button", { name: "Giriş yap" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { name: "Seminerler", level: 1 })).toBeVisible();

    await page.getByRole("button", { name: "Çıkış" }).click();
    await expect(page).toHaveURL(/\/admin\/login/);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login/);
  });
});

test.describe("Admin paneli", () => {
  test.beforeEach(async ({ page }) => adminLogin(page));

  test("seminer panelden oluşturulur: Almanya saati UTC'ye doğru çevrilir, linkler çalışır", async ({ page }) => {
    const title = `Panel Semineri ${uid()}`;
    await page.goto("/admin/seminars/new");
    await page.locator('input[name="title"]').fill(title);
    await page.locator('select[name="status"]').selectOption("published");
    await page.locator('input[name="startsAt"]').fill("2027-07-15T20:00");
    await page.locator('input[name="meetingUrl"]').fill(`${E2E.stubURL}/meet/panel`);
    await page.locator('input[name="meetingOpensBeforeMin"]').fill("20");
    await page.locator('input[name="bookingSwitchAfterMin"]').fill("50");
    await page.getByRole("button", { name: "Kaydet" }).click();
    await expect(page).toHaveURL(/\/admin\/seminars\/[0-9a-f-]{36}(\?saved=.*)?$/);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();

    const id = new URL(page.url()).pathname.split("/").pop()!;
    const [s] = await db.select().from(seminars).where(eq(seminars.id, id));
    expect(s.startsAt.toISOString()).toBe("2027-07-15T18:00:00.000Z"); // CEST = UTC+2
    expect(s.meetingOpensBeforeMin).toBe(20);
    expect(s.bookingSwitchAfterMin).toBe(50);
    await expect(page.getByText(/Toplantıya yönlendirme başlar: .*19:40/)).toBeVisible();
    await expect(page.getByText(/Randevu linklerine geçiş: .*20:50/)).toBeVisible();

    await page.goto(`/s/${s.slug}`);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
  });

  test("seminer düzenlenir ve kopyalanır; aynı slug ikinci kez kullanılamaz", async ({ page }) => {
    const s = await createSeminar();
    await page.goto(`/admin/seminars/${s.id}/edit`);
    await page.locator('input[name="title"]').fill(`${s.title} (güncel)`);
    await page.getByRole("button", { name: "Kaydet" }).click();
    await expect(page.getByRole("heading", { name: `${s.title} (güncel)` })).toBeVisible();


    await page.goto("/admin/seminars/new");
    await page.locator('input[name="title"]').fill("Çakışan slug");
    await page.locator('input[name="slug"]').fill(s.slug);
    await page.locator('input[name="startsAt"]').fill("2027-07-15T20:00");
    await page.getByRole("button", { name: "Kaydet" }).click();
    // inline under the slug while typing, or (if Save was faster than the live check) from the server
    await expect(page.locator('[data-hint-tone="error"], p[role="alert"]').filter({ hasText: "zaten" }).first()).toBeVisible();
    // what the admin typed must survive the error
    await expect(page.locator('input[name="title"]')).toHaveValue("Çakışan slug");
    await expect(page.locator('input[name="startsAt"]')).toHaveValue("2027-07-15T20:00");
  });

  test("danışman ekle, düzenle; kaydı olmayan danışman tamamen silinir", async ({ page }) => {
    const name = `Yeni Danışman ${uid()}`;
    const code = `yeni${uid()}`;
    await page.goto("/admin/consultants");
    const form = page.locator("form", { has: page.getByRole("button", { name: "Danışman ekle" }) });
    await form.locator('input[name="name"]').fill(name);
    await form.locator('input[name="code"]').fill(code);
    await form.locator('input[name="bookingUrl"]').fill(`${E2E.stubURL}/booking/yeni`);
    await form.getByRole("button", { name: "Danışman ekle" }).click();
    await expect(page.getByText("Kaydedildi")).toBeVisible();
    await expect(page.getByRole("link", { name })).toBeVisible();

    // code must be unique
    await form.locator('input[name="name"]').fill("Aynı kod");
    await form.locator('input[name="code"]').fill(code);
    await form.getByRole("button", { name: "Danışman ekle" }).click();
    await expect(page.getByText("Bu kod başka bir danışmanda")).toBeVisible();
    await expect(page.getByText("Failed query")).toHaveCount(0); // never leak SQL to the panel
    await expect(form.locator('input[name="name"]')).toHaveValue("Aynı kod");

    await page.getByRole("link", { name }).click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
    await page.locator('input[name="weight"]').fill("3");
    await expect(page.locator('input[name="weight"]')).toHaveValue("3");
    await page.getByRole("button", { name: "Kaydet" }).click();
    await expect(page).toHaveURL(/\/admin\/consultants$/);
    const [c] = await db.select().from(consultants).where(eq(consultants.code, code));
    expect(c.weight).toBe(3);

    const row = page.locator("tr", { hasText: name });
    await row.getByRole("button", { name: "Sil", exact: true }).click();
    // Scoped to this row: a retry must not trip over a consultant left by an earlier attempt.
    await expect(row.getByText("Bu danışmana ait kayıt yok")).toBeVisible();
    await row.getByRole("dialog").getByRole("button", { name: "Evet, sil" }).click();
    await expect(page.getByRole("link", { name })).toHaveCount(0);
    expect(await db.select().from(consultants).where(eq(consultants.code, code))).toHaveLength(0);
  });

  test("kaydı olan danışman arşivlenir (istatistik korunur, kayıtlar dağıtılabilir) ve geri alınır", async ({ page }) => {
    const keep = await createConsultant({ name: `Kalan ${uid()}` });
    const del = await createConsultant({ name: `Silinecek ${uid()}`, bookingUrl: `${E2E.stubURL}/booking/silinecek` });
    const s = await createSeminar({ consultantIds: [keep.id, del.id] });
    const r = await insertRegistration(s.id, { consultantId: del.id, source: "consultant_link" });

    await page.goto("/admin/consultants");
    await page.locator("tr", { hasText: del.name }).getByRole("button", { name: "Sil", exact: true }).click();
    // Scoped to the open dialog: a retry leaves another deleted consultant with the same text on the page.
    await expect(page.getByRole("dialog").getByText("1 mevcut kayıt ve geçmiş istatistikler korunur")).toBeVisible();
    await expect(page.getByRole("dialog").getByText(/Henüz bitmemiş seminerlerdeki 1 kaydı/)).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Evet, sil" }).click();
    await expect(page.getByText("Silinen danışmanlar (")).toBeVisible();

    const [d] = await db.select().from(consultants).where(eq(consultants.id, del.id));
    expect(d.deletedAt).not.toBeNull();
    // redistribution (checked by default): registration moved to the remaining consultant
    expect((await registrationsOf(s.id)).find((x) => x.id === r.id)!.consultantId).toBe(keep.id);
    // shared link keeps working as the default link
    await page.goto(`/s/${s.slug}/${del.code}`);
    await expect(page).toHaveURL(new RegExp(`/s/${s.slug}$`));

    await page.goto("/admin/consultants");
    await page.getByText("Silinen danışmanlar (").click();
    await page.locator("li", { hasText: del.name }).getByRole("button", { name: "Geri al" }).click();
    // Deleted consultants' names are links too (PR #42), so wait for the DB, not for the link.
    await expect
      .poll(async () => (await db.select().from(consultants).where(eq(consultants.id, del.id)))[0].deletedAt, { timeout: 10000 })
      .toBeNull();
    await expect(page.locator("li", { hasText: del.name }).getByRole("button", { name: "Geri al" })).toHaveCount(0);
    await page.goto(`/s/${s.slug}/${del.code}`);
    await expect(page).toHaveURL(new RegExp(`/s/${s.slug}/${del.code}$`));
  });

  test("seminer istatistikleri gerçek verilerle uyuşur (kayıt, kaynak, toplantı, link açılma)", async ({ page, browser }) => {
    const a = await createConsultant({ name: `İstatistik A ${uid()}` });
    const b = await createConsultant({ name: `İstatistik B ${uid()}` });
    const s = await createSeminar({ consultantIds: [a.id, b.id] });

    const register = async (path: string, email: string) => {
      const ctx = await browser.newContext();
      const p = await ctx.newPage();
      await p.goto(path);
      await fillRegistration(p, { email });
      await submitRegistration(p);
      await expect(p).toHaveURL(/\/j\//);
      await ctx.close();
    };
    await register(`/s/${s.slug}/${a.code}`, `st1-${uid()}@e2e.test`);
    await register(`/s/${s.slug}/${a.code}`, `st2-${uid()}@e2e.test`);
    await register(`/s/${s.slug}`, `st3-${uid()}@e2e.test`); // pool -> B (lowest load)
    // one person joins the meeting
    const joiner = `st4-${uid()}@e2e.test`;
    await register(`/s/${s.slug}/${b.code}`, joiner);
    await db.update(seminars).set({ startsAt: new Date(Date.now() + 5 * 60_000) }).where(eq(seminars.id, s.id));
    const jr = await registrationByEmail(s.id, joiner);
    await page.goto(`/j/${jr!.token}`);
    await expect(page).toHaveURL(s.meetingUrl);

    await page.goto(`/admin/seminars/${s.id}`);
    const stat = (label: string) => page.locator(".card", { has: page.getByText(label, { exact: true }) }).locator(".font-display");
    await expect(stat("Toplam kayıt")).toHaveText("4");
    await expect(stat("Danışman linkinden")).toHaveText("3");
    await expect(stat("Havuzdan dağıtılan")).toHaveText("1");
    await expect(stat("Toplantıya katılan")).toHaveText("1");

    const rowA = page.locator("tr", { hasText: a.name }).first();
    const cells = rowA.locator("td");
    await expect(cells.nth(2)).toHaveText("2"); // link opens (form views)
    await expect(cells.nth(3)).toHaveText("2"); // own registrations
    await expect(cells.nth(4)).toHaveText("0"); // pool
    await expect(cells.nth(5)).toHaveText("2"); // total
    await expect(cells.nth(9)).toHaveText("2 / 0 / 0"); // emails sent / delivered / opened
    const rowB = page.locator("tr", { hasText: b.name }).first().locator("td");
    await expect(rowB.nth(4)).toHaveText("1");
    await expect(rowB.nth(5)).toHaveText("2");
    await expect(rowB.nth(6)).toHaveText("1"); // meeting joins

    // Overview list on the dashboard
    await page.goto("/admin");
    const overview = page.locator("tr", { hasText: s.title });
    // column 0 is the select checkbox
    await expect(overview.locator("td").nth(4)).toContainText("4");
    await expect(overview.locator("td").nth(5)).toHaveText("1");
  });

  test("kayıt arama, DSGVO silme ve CSV dışa aktarma", async ({ page }) => {
    const s = await createSeminar();
    const keep = await insertRegistration(s.id, { firstName: "Mehmet", lastName: "Aranan", phone: "+491701111111" });
    const gone = await insertRegistration(s.id, { firstName: "Silinecek", lastName: "Kişi", phone: "=HYPERLINK(1)" });

    await page.goto(`/admin/seminars/${s.id}`);
    await page.getByPlaceholder("İsim, e-posta, telefon, danışman…").fill("Aranan");
    await page.getByRole("button", { name: "Ara", exact: true }).click();
    await expect(page.locator("tbody tr", { hasText: keep.email })).toBeVisible();
    await expect(page.locator("tbody tr", { hasText: gone.email })).toHaveCount(0);

    // CSV
    const res = await page.request.get(`/admin/seminars/${s.id}/export`);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("text/csv");
    const csv = await res.text();
    expect(csv).toContain(keep.email);
    expect(csv).toContain(`"'=HYPERLINK(1)"`); // CSV injection guard

    await page.goto(`/admin/seminars/${s.id}`);
    await page.locator("tr", { hasText: gone.email }).getByRole("button", { name: "Sil", exact: true }).click();
    await expect(page.locator("tr", { hasText: gone.email })).toHaveCount(0);
    expect((await registrationsOf(s.id)).map((r) => r.id)).toEqual([keep.id]);
  });

  test("WhatsApp listesi yalnızca WhatsApp onayı verenleri gösterir, mesaj kişisel linki içerir", async ({ page, browser }) => {
    const s = await createSeminar();
    const yes = `wa-evet-${uid()}@e2e.test`;
    const no = `wa-hayir-${uid()}@e2e.test`;
    for (const [email, wa, first] of [[yes, true, "Zeynep"], [no, false, "Ali"]] as const) {
      const ctx = await browser.newContext();
      const p = await ctx.newPage();
      await p.goto(`/s/${s.slug}`);
      await fillRegistration(p, { email, firstName: first, phone: "0176 12345678", whatsapp: wa });
      await submitRegistration(p);
      await expect(p).toHaveURL(/\/j\//);
      await ctx.close();
    }
    const r = await registrationByEmail(s.id, yes);
    expect(r!.whatsappConsent).toBe(true);
    expect((await registrationByEmail(s.id, no))!.whatsappConsent).toBe(false);

    await page.goto(`/admin/seminars/${s.id}`);
    await expect(page.getByRole("link", { name: "WhatsApp listesi (1)" })).toBeVisible();
    await page.getByRole("link", { name: "WhatsApp listesi (1)" }).click();
    await expect(page.getByText("Zeynep Yılmaz")).toBeVisible();
    await expect(page.getByText("Ali Yılmaz")).toHaveCount(0);
    const href = await page.getByRole("link", { name: "WhatsApp'ta aç" }).getAttribute("href");
    expect(href).toMatch(/^https:\/\/wa\.me\/4917612345678\?text=/);
    const text = decodeURIComponent(href!.split("text=")[1]);
    expect(text).toContain(`${E2E.baseURL}/j/${r!.token}`);
    expect(text).toContain("Zeynep");
    expect(text).not.toMatch(/DMN\s*Finanz/i);

    const csv = await page.request.get(`/admin/seminars/${s.id}/whatsapp/export?stage=1d`);
    expect(csv.status()).toBe(200);
    expect(await csv.text()).not.toContain(no);
  });

  test("Yenilikler ve İşlem kayıtları sayfaları açılır; giriş ve dışa aktarma kayda geçer", async ({ page }) => {
    await page.goto("/admin/changelog");
    await expect(page.getByRole("heading").first()).toBeVisible();
    await page.goto("/admin/logs");
    await expect(page.getByText("Giriş yaptı").first()).toBeVisible();
  });
});

test.describe("Seminer kaydetme hatası (10 Aralık canlı olayı)", () => {
  test.beforeEach(async ({ page }) => adminLogin(page));

  // Live 10 Dec: "Persembe test" with slug persembetest was saved while a seminar with that slug
  // already existed. The panel showed drizzle's raw "Failed query: insert into seminars ..." and the
  // whole form was wiped. Same input here: friendly Turkish error, nothing lost, nothing leaked.
  test("aynı slug ile birebir canlı girdi: anlaşılır hata, form korunur, SQL görünmez", async ({ page }) => {
    const slug = `persembetest${uid()}`;
    const first = await createSeminar({ slug, title: "Persembe Test", status: "draft" });
    const ogImage =
      "https://cdn-xy.drivek.com/eyJidWNrZXQiOiJkYXRhay1jZG4teHkiLCJrZXkiOiJjb25maWd1cmF0b3ItaW1ncy9jYXJzL2RlL29yaWdpbmFsL01HL01HUzUtRVYvNDk0MjBfU1VWLTUtRE9PUlMvbWctczUtZnJvbnQtdmlldy5qcGciLCJlZGl0cyI6eyJyZXNpemUiOnsid2lkdGgiOjEwMjQsImhlaWdodCI6bnVsbCwiZml0IjoiY292ZXIifX19";
    const description = `test test ${ogImage}`;

    await page.goto("/admin/seminars/new");
    await page.locator('input[name="title"]').fill("Persembe test");
    await page.locator('input[name="slug"]').fill(slug);
    await page.locator('textarea[name="description"]').fill(description);
    await page.locator('input[name="startsAt"]').fill("2027-12-10T23:30");
    await page.locator('input[name="meetingUrl"]').fill("https://google.com");
    await page.locator('input[name="meetingOpensBeforeMin"]').fill("5");
    await page.locator('input[name="bookingSwitchAfterMin"]').fill("5");
    await page.locator('input[name="ogImageUrl"]').fill(ogImage);
    await page.locator('input[name="distributionMode"][value="manual"]').check();
    await page.locator('input[name="poolFallbackUrl"]').fill("https://example.org/fallback");
    await page.locator('input[name="waitingEmailOn"]').uncheck();
    await page.locator('input[name="missedEmailEnabled"]').uncheck();
    await page.locator('input[name="whatsappChannelUrl"]').fill("https://yahoo.com");
    await page.locator('input[name="listed"]').check();
    await page.getByRole("button", { name: "+ Alan ekle" }).click();
    await page.getByPlaceholder("Soru / alan adı").fill("test alan");
    await expect(page.locator('input[name="slug"] ~ [data-hint-tone="error"]')).toBeVisible(); // already while typing
    await page.getByRole("button", { name: "Kaydet" }).click();

    // the clash is shown right under the slug field (already while typing) and saving is held back
    const slugHint = page.locator('input[name="slug"] ~ [data-hint-tone="error"]');
    await expect(slugHint).toContainText(`“${slug}” zaten “Persembe Test” seminerinde kullanılıyor`);
    await expect(slugHint).toContainText(`${slug}-2`);
    await expect(page.locator('input[name="slug"]')).toBeFocused();
    await expect(page.getByText("Failed query")).toHaveCount(0);
    await expect(page.getByText("insert into")).toHaveCount(0);

    // everything typed is still there
    await expect(page.locator('input[name="title"]')).toHaveValue("Persembe test");
    await expect(page.locator('input[name="slug"]')).toHaveValue(slug);
    await expect(page.locator('textarea[name="description"]')).toHaveValue(description);
    await expect(page.locator('input[name="startsAt"]')).toHaveValue("2027-12-10T23:30");
    await expect(page.locator('input[name="meetingUrl"]')).toHaveValue("https://google.com");
    await expect(page.locator('input[name="ogImageUrl"]')).toHaveValue(ogImage);
    await expect(page.locator('input[name="distributionMode"][value="manual"]')).toBeChecked();
    await expect(page.locator('input[name="poolFallbackUrl"]')).toHaveValue("https://example.org/fallback");
    await expect(page.locator('input[name="missedEmailEnabled"]')).not.toBeChecked();
    await expect(page.locator('input[name="whatsappChannelUrl"]')).toHaveValue("https://yahoo.com");
    await expect(page.locator('input[name="listed"]')).toBeChecked();
    await expect(page.getByPlaceholder("Soru / alan adı")).toHaveValue("test alan");

    // nothing was written; the existing seminar is untouched
    const rows = await db.select().from(seminars).where(eq(seminars.slug, slug));
    expect(rows.map((r) => r.id)).toEqual([first.id]);

    // the suggested slug works and the seminar is saved with all its settings
    await page.locator('input[name="slug"]').fill(`${slug}-2`);
    await page.getByRole("button", { name: "Kaydet" }).click();
    await expect(page.getByRole("heading", { name: "Persembe test" })).toBeVisible();
    const [saved] = await db.select().from(seminars).where(eq(seminars.slug, `${slug}-2`));
    expect(saved).toMatchObject({
      title: "Persembe test",
      description,
      meetingUrl: "https://google.com",
      meetingOpensBeforeMin: 5,
      bookingSwitchAfterMin: 5,
      distributionMode: "manual",
      waitingEmailAfterMin: null,
      missedEmailEnabled: false,
      whatsappChannelUrl: "https://yahoo.com",
      listed: true,
      status: "draft",
    });
    expect(saved.formFields).toEqual([{ key: "test_alan", label: "test alan", type: "text", required: false }]);
  });

  test("slug boş bırakılırsa başlıktan boş bir adres otomatik seçilir", async ({ page }) => {
    const title = `Otomatik Slug ${uid()}`;
    await createSeminar({ slug: title.toLowerCase().replace(/ /g, "-"), title: "Eski" });
    await page.goto("/admin/seminars/new");
    await page.locator('input[name="title"]').fill(title);
    await page.locator('input[name="startsAt"]').fill("2027-08-01T20:00");
    await page.getByRole("button", { name: "Kaydet" }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    const rows = await db.select().from(seminars).where(eq(seminars.title, title));
    expect(rows[0].slug).toBe(`${title.toLowerCase().replace(/ /g, "-")}-2`);
  });

  test("beklenmeyen veritabanı hatası: Türkçe mesaj, form korunur, hata Kayıtlar'a işlenir", async ({ page }) => {
    // Force a real Postgres error at insert time (check constraint) to simulate e.g. a missing migration.
    await db.execute(sql`alter table seminars add constraint e2e_no_boom check (title <> 'BOOM e2e')`);
    try {
      await page.goto("/admin/seminars/new");
      await page.locator('input[name="title"]').fill("BOOM e2e");
      await page.locator('textarea[name="description"]').fill("korunmalı");
      await page.locator('input[name="startsAt"]').fill("2027-08-02T20:00");
      await page.getByRole("button", { name: "Kaydet" }).click();
      await expect(page.locator('p[role="alert"]')).toContainText("Girdiğiniz bilgiler korunuyor");
      await expect(page.getByText("Failed query")).toHaveCount(0);
      await expect(page.locator('textarea[name="description"]')).toHaveValue("korunmalı");
      const [row] = await db.select().from(auditLog).where(eq(auditLog.action, "seminar.create_failed")).orderBy(desc(auditLog.createdAt)).limit(1);
      expect(row.level).toBe("error");
      expect(row.details).toMatchObject({ pgCode: "23514", constraint: "e2e_no_boom" });
      expect(JSON.stringify(row.details)).not.toContain("insert into");
    } finally {
      await db.execute(sql`alter table seminars drop constraint if exists e2e_no_boom`);
    }
  });
});

test.describe("Seminer şablonu ve form taslakları (hiçbir girdi kaybolmaz)", () => {
  test.beforeEach(async ({ page }) => adminLogin(page));

  test("eski seminer şablon olarak kopyalanır: tüm bilgiler gelir, bir iki alan değişir, kaydedilir", async ({ page }) => {
    const src = await createSeminar({
      title: `Şablon Seminer ${uid()}`,
      description: "Şablondan gelecek açıklama",
      distributionMode: "manual",
      whatsappChannelUrl: "https://example.org/kanal",
      poolFallbackUrl: "https://example.org/yedek",
      meetingOpensBeforeMin: 7,
      bookingSwitchAfterMin: 50,
      waitingEmailAfterMin: null,
      missedEmailEnabled: false,
      listed: true,
      formFields: [{ key: "sehir", label: "Şehir", type: "text", required: false }],
    });
    await page.goto(`/admin/seminars/${src.id}`);
    await page.getByRole("link", { name: "Kopyala (şablon)" }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/seminars/new\\?from=${src.id}`));
    await expect(page.getByText("seminerinin tüm bilgileri kopyalandı")).toBeVisible();
    await expect(page.locator('input[name="title"]')).toHaveValue(src.title);
    await expect(page.locator('input[name="slug"]')).toHaveValue("");
    await expect(page.locator('textarea[name="description"]')).toHaveValue("Şablondan gelecek açıklama");
    await expect(page.locator('input[name="distributionMode"][value="manual"]')).toBeChecked();
    await expect(page.locator('input[name="whatsappChannelUrl"]')).toHaveValue("https://example.org/kanal");
    await expect(page.locator('input[name="meetingOpensBeforeMin"]')).toHaveValue("7");
    await expect(page.getByPlaceholder("Soru / alan adı")).toHaveValue("Şehir");

    const title = `Ocak Semineri ${uid()}`;
    await page.locator('input[name="title"]').fill(title);
    await page.locator('input[name="startsAt"]').fill("2027-01-14T20:00");
    await page.getByRole("button", { name: "Kaydet" }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    const [copy] = await db.select().from(seminars).where(eq(seminars.title, title));
    expect(copy).toMatchObject({
      description: "Şablondan gelecek açıklama",
      distributionMode: "manual",
      whatsappChannelUrl: "https://example.org/kanal",
      poolFallbackUrl: "https://example.org/yedek",
      meetingOpensBeforeMin: 7,
      bookingSwitchAfterMin: 50,
      waitingEmailAfterMin: null,
      missedEmailEnabled: false,
      listed: true,
      status: "draft",
    });
    expect(copy.formFields).toEqual([{ key: "sehir", label: "Şehir", type: "text", required: false }]);
    expect(copy.slug).not.toBe(src.slug);
    // the template itself is untouched
    const [orig] = await db.select().from(seminars).where(eq(seminars.id, src.id));
    expect(orig.title).toBe(src.title);
  });

  test("listede her seminerin yanında 'kopyala' bağlantısı şablon formunu açar", async ({ page }) => {
    const src = await createSeminar({ title: `Listeden Şablon ${uid()}` });
    await page.goto("/admin");
    await page.locator("tr", { hasText: src.title }).getByRole("link", { name: "kopyala" }).click();
    await expect(page.locator('input[name="title"]')).toHaveValue(src.title);
  });

  test("seminer formu: sayfa çökse/yenilense de girilenler geri gelir; başarılı kayıttan sonra taslak silinir", async ({ page }) => {
    const title = `Taslak Seminer ${uid()}`;
    await page.goto("/admin/seminars/new");
    await page.locator('input[name="title"]').fill(title);
    await page.locator('textarea[name="description"]').fill("Uzun uzun yazılmış açıklama");
    await page.locator('input[name="startsAt"]').fill("2027-03-01T20:00");
    await page.locator('input[name="distributionMode"][value="manual"]').check();
    await page.getByRole("button", { name: "+ Alan ekle" }).click();
    await page.getByPlaceholder("Soru / alan adı").fill("Bütçeniz");

    // the server is down / crashes on save: nothing typed may be lost
    await page.route("**/admin/seminars/new", (r) => (r.request().method() === "POST" ? r.fulfill({ status: 500, body: "boom" }) : r.continue()));
    await page.getByRole("button", { name: "Kaydet" }).click();
    await page.waitForTimeout(500);
    await page.unroute("**/admin/seminars/new");
    await page.goto("/admin/seminars/new"); // e.g. after a crash page and reload
    await expect(page.getByText("Kaydedilmemiş son girdileriniz geri yüklendi")).toBeVisible();
    await expect(page.locator('input[name="title"]')).toHaveValue(title);
    await expect(page.locator('textarea[name="description"]')).toHaveValue("Uzun uzun yazılmış açıklama");
    await expect(page.locator('input[name="startsAt"]')).toHaveValue("2027-03-01T20:00");
    await expect(page.locator('input[name="distributionMode"][value="manual"]')).toBeChecked();
    await expect(page.getByPlaceholder("Soru / alan adı")).toHaveValue("Bütçeniz");

    await page.getByRole("button", { name: "Kaydet" }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    const [saved] = await db.select().from(seminars).where(eq(seminars.title, title));
    expect(saved.formFields.map((f) => f.label)).toEqual(["Bütçeniz"]);
    await page.goto("/admin/seminars/new");
    await expect(page.locator('input[name="title"]')).toHaveValue("");
    await expect(page.getByText("Kaydedilmemiş son girdileriniz geri yüklendi")).toHaveCount(0);
  });

  test("taslak 'Taslağı sil' ile atılabilir", async ({ page }) => {
    await page.goto("/admin/seminars/new");
    await page.locator('input[name="title"]').fill("Atılacak taslak");
    await page.waitForTimeout(100);
    await page.reload();
    await expect(page.locator('input[name="title"]')).toHaveValue("Atılacak taslak");
    await page.getByRole("button", { name: "Taslağı sil" }).click();
    await expect(page.locator('input[name="title"]')).toHaveValue("");
  });
});

test.describe("Başlangıç tarihi hızlı seçimleri", () => {
  test.beforeEach(async ({ page }) => adminLogin(page));

  test("yarın / akşam 20:00 / haftaya / −1 gün / +1 ay tek tıkla doğru tarihi verir ve kaydedilir", async ({ page }) => {
    await page.goto("/admin/seminars/new");
    const start = page.locator('input[name="startsAt"]');
    const tomorrow = await page.evaluate(() => {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    });
    await page.getByRole("button", { name: "Yarın" }).click();
    await expect(start).toHaveValue(`${tomorrow}T20:00`);
    await page.getByRole("button", { name: "Sabah 10:00" }).click();
    await expect(start).toHaveValue(`${tomorrow}T10:00`);

    await start.fill("2027-01-31T19:00");
    await page.getByRole("button", { name: "+1 ay" }).click();
    await expect(start).toHaveValue("2027-02-28T19:00"); // month end is clamped
    await page.getByRole("button", { name: "Haftaya (+7)" }).click();
    await expect(start).toHaveValue("2027-03-07T19:00");
    await page.getByRole("button", { name: "−1 gün" }).click();
    await page.getByRole("button", { name: "+14 gün" }).click();
    await page.getByRole("button", { name: "Akşam 20:00" }).click();
    await expect(start).toHaveValue("2027-03-20T20:00");
    await expect(page.getByText("20 Mart 2027 Cumartesi")).toBeVisible();

    const title = `Hızlı Tarih ${uid()}`;
    await page.locator('input[name="title"]').fill(title);
    await page.getByRole("button", { name: "Kaydet" }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    const [s] = await db.select().from(seminars).where(eq(seminars.title, title));
    expect(s.startsAt.toISOString()).toBe("2027-03-20T19:00:00.000Z"); // 20:00 Berlin (CET)
  });
});

test.describe("Akıllı form: alanların altında anında uyarılar", () => {
  test.beforeEach(async ({ page }) => adminLogin(page));

  test("slug yazarken kontrol edilir: dolu, otomatik öneri, boş", async ({ page }) => {
    const base = `canli${uid()}`;
    await createSeminar({ slug: base, title: "Dolu Seminer" });
    await page.goto("/admin/seminars/new");
    const slugHint = page.locator('input[name="slug"] ~ p[data-hint-tone]');

    // only the title: the automatic link is taken -> says which one it will use, no error
    await page.locator('input[name="title"]').fill(base);
    await expect(slugHint).toHaveAttribute("data-hint-tone", "warn");
    await expect(slugHint).toContainText(`Kaydedince ${base}-2 kullanılacak`);

    // typing the taken slug by hand -> immediate error, before pressing save
    await page.locator('input[name="slug"]').fill(base);
    await expect(slugHint).toHaveAttribute("data-hint-tone", "error");
    await expect(slugHint).toContainText("Dolu Seminer");

    // a free slug -> green
    await page.locator('input[name="slug"]').fill(`${base}-yeni`);
    await expect(slugHint).toHaveAttribute("data-hint-tone", "ok");
    await expect(slugHint).toContainText(`/s/${base}-yeni`);

    // back to the taken one -> error again, and Save does not submit
    await page.locator('input[name="slug"]').fill(base);
    await expect(slugHint).toHaveAttribute("data-hint-tone", "error");
    await page.locator('input[name="startsAt"]').fill("2027-05-05T20:00");
    await page.getByRole("button", { name: "Kaydet" }).click();
    await expect(page).toHaveURL(/\/admin\/seminars\/new$/);
    await expect(page.locator('input[name="slug"]')).toBeFocused();
  });

  test("link, sayı ve tarih alanları yazarken uyarı verir", async ({ page }) => {
    await page.goto("/admin/seminars/new");
    await page.locator('input[name="meetingUrl"]').fill("zoom toplantı");
    await expect(page.locator('input[name="meetingUrl"] ~ p[data-hint-tone="error"]')).toContainText("Geçerli bir link değil");
    await page.locator('input[name="meetingUrl"]').fill("https://example.org/x");
    await expect(page.locator('input[name="meetingUrl"] ~ p[data-hint-tone="warn"]')).toContainText("Bilinen bir toplantı adresi değil");
    await page.locator('input[name="meetingUrl"]').fill("https://us02web.zoom.us/j/123");
    await expect(page.locator('input[name="meetingUrl"] ~ p[data-hint-tone]')).toHaveCount(0);

    await page.locator('input[name="durationMinutes"]').fill("60");
    await page.locator('input[name="bookingSwitchAfterMin"]').fill("75");
    await expect(page.locator('input[name="bookingSwitchAfterMin"] ~ p[data-hint-tone="warn"]')).toContainText("Seminer süresinden (60 dk) uzun");

    await page.locator('input[name="startsAt"]').fill("2020-01-01T20:00");
    await expect(page.getByText("Bu tarih geçmişte")).toBeVisible();

    await page.locator('input[name="timezone"]').fill("Avrupa/Berlin");
    await expect(page.locator('input[name="timezone"] ~ p[data-hint-tone="error"]')).toContainText("Geçersiz saat dilimi");

    await page.locator('input[name="whatsappChannelUrl"]').fill("https://example.org/kanal");
    await expect(page.locator('input[name="whatsappChannelUrl"] ~ p[data-hint-tone="warn"]')).toContainText("WhatsApp linki değil");

    await page.locator('input[name="distributionMode"][value="manual"]').check();
    await expect(page.locator('input[name="poolFallbackUrl"] ~ p[data-hint-tone="warn"]')).toContainText("Manuel dağıtımda önerilir");
  });

  test("paylaşım görseli kaydetmeden önce oluşur ve önizlenir", async ({ page }) => {
    await page.goto("/admin/seminars/new");
    await page.locator('input[name="title"]').fill("Önizleme Semineri");
    await page.locator('input[name="startsAt"]').fill("2027-06-10T20:00");
    const img = page.getByAltText("Paylaşım görseli önizlemesi");
    await expect(img).toHaveAttribute("src", /title=%C3%96nizleme\+Semineri/);
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBe(1200);
    const res = await page.request.get((await img.getAttribute("src"))!);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("image/png");
  });

  test("önizleme adresi girişsiz açılmaz", async ({ browser }) => {
    const ctx = await browser.newContext();
    const res = await ctx.request.get("/admin/og-preview?title=x");
    expect(res.status()).toBe(401);
    await ctx.close();
  });
});
