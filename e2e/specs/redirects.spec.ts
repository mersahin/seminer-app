import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { consultants, linkClicks, seminars } from "../../src/db/schema";
import {
  clicksOf,
  createConsultant,
  createSeminar,
  db,
  fillRegistration,
  insertRegistration,
  registrationByEmail,
  submitRegistration,
  uid,
  waitForEmails,
} from "../helpers";
import { E2E } from "../env";

/**
 * Server-side "clock simulation": each test places the seminar in time relative to now
 * (startsInMin), so the real server clock falls into the phase under test:
 *   before  : now < start - 15 min
 *   live    : start - 15 min <= now < start + 45 min   -> meeting
 *   booking : start + 45 min <= now < start + 90 min   -> consultant booking link
 *   ended   : now >= start + 90 min
 */
test.describe("Kişisel link (/j) aşamaları", () => {

  test("seminerden önce: bilgi sayfası + geri sayım, takvim linkleri, tıklama kaydı", async ({ page }) => {
    const s = await createSeminar({ startsInMin: 3 * 24 * 60 });
    const r = await insertRegistration(s.id);
    await page.goto(`/j/${r.token}`);
    await expect(page.getByText("Seminer girişine kalan süre")).toBeVisible();
    await expect(page.getByText("Giriş, seminerden 15 dakika önce açılır")).toBeVisible();
    await expect(page.getByRole("link", { name: "Google" })).toHaveAttribute("href", /calendar\.google\.com/);
    await expect(page.getByRole("link", { name: "Apple / iCal" })).toHaveAttribute("href", `/j/${r.token}/ics`);
    await expect(page).toHaveTitle(/\d+g \d{2}:\d{2}:\d{2}/); // live countdown in the tab title
    expect(page.url()).not.toContain("meet.e2e.test");
    expect((await clicksOf(r.id)).map((c) => c.action)).toEqual(["info"]);

    // .ics download from the personal page
    const res = await page.request.get(`/j/${r.token}/ics`);
    expect(res.headers()["content-type"]).toContain("text/calendar");
    expect(await res.text()).toContain(`${E2E.baseURL}/j/${r.token}`);
  });

  test("toplantı açılış saati gelince sayfa kendiliğinden toplantıya yönlendirir (cihaz saati yanlış olsa bile)", async ({ page }) => {
    // Opens 8 seconds from now (start = now + 15 min + 8 s).
    const s = await createSeminar({ startsInMin: 15 + 8 / 60 });
    const r = await insertRegistration(s.id);
    // Wrong device clock: 2 hours behind. The page must use the server clock.
    await page.clock.install({ time: new Date(Date.now() - 2 * 60 * 60_000) });
    await page.goto(`/j/${r.token}`);
    await expect(page.getByText("Seminer girişine kalan süre")).toBeVisible();
    await page.waitForURL(s.meetingUrl, { timeout: 25_000 });
    await expect.poll(async () => (await clicksOf(r.id)).map((c) => c.action)).toContain("meeting");
  });

  test("toplantı açıkken (X dk önce → 45. dk) kişisel link toplantıya gider", async ({ page }) => {
    const s = await createSeminar({ startsInMin: 10 }); // opens 15 min before -> already open
    const r = await insertRegistration(s.id);
    await page.goto(`/j/${r.token}`);
    await expect(page).toHaveURL(s.meetingUrl);
    const s2 = await createSeminar({ startsInMin: -30 }); // 30 min in, still before the 45th minute
    const r2 = await insertRegistration(s2.id);
    await page.goto(`/j/${r2.token}`);
    await expect(page).toHaveURL(s2.meetingUrl);
  });

  test("toplantı linki henüz girilmemişse bekleme ekranı gösterilir, döngüye girmez", async ({ page }) => {
    const s = await createSeminar({ startsInMin: 5, meetingUrl: "" });
    const r = await insertRegistration(s.id);
    await page.goto(`/j/${r.token}`);
    await expect(page.getByText("Seminer linki birazdan burada olacak")).toBeVisible();
    await page.waitForTimeout(3000);
    expect(new URL(page.url()).pathname).toBe(`/j/${r.token}`);
  });

  test("45. dakikadan sonra danışmanın randevu linkine gider", async ({ page }) => {
    const c = await createConsultant({ bookingUrl: `${E2E.stubURL}/booking/elif-${uid()}` });
    const s = await createSeminar({ startsInMin: -50, consultantIds: [c.id] });
    const r = await insertRegistration(s.id, { consultantId: c.id });
    await page.goto(`/j/${r.token}`);
    await expect(page).toHaveURL(c.bookingUrl!);
    expect((await clicksOf(r.id)).map((x) => x.action)).toEqual(["booking"]);
    // after the seminar ended as well
    const s2 = await createSeminar({ startsInMin: -24 * 60, consultantIds: [c.id] });
    const r2 = await insertRegistration(s2.id, { consultantId: c.id });
    await page.goto(`/j/${r2.token}`);
    await expect(page).toHaveURL(c.bookingUrl!);
  });

  test("randevu linki yedekleri: danışman linki yoksa seminer varsayılanı, o da yoksa genel varsayılan", async ({ page }) => {
    const c = await createConsultant({ bookingUrl: null });
    const sWithDefault = await createSeminar({ startsInMin: -50, defaultBookingUrl: `${E2E.stubURL}/booking/seminer-varsayilan` });
    const r1 = await insertRegistration(sWithDefault.id, { consultantId: c.id });
    await page.goto(`/j/${r1.token}`);
    await expect(page).toHaveURL(`${E2E.stubURL}/booking/seminer-varsayilan`);

    const sNoDefault = await createSeminar({ startsInMin: -50 });
    const r2 = await insertRegistration(sNoDefault.id, { consultantId: c.id });
    await page.goto(`/j/${r2.token}`);
    await expect(page).toHaveURL(E2E.tenantBookingUrl);
  });

  test("danışmanı olmayan kişi havuz yedek linkine (ör. Betül'ün linki) gider", async ({ page }) => {
    const s = await createSeminar({ startsInMin: -50, poolFallbackUrl: `${E2E.stubURL}/fallback/betul`, defaultBookingUrl: `${E2E.stubURL}/booking/x` });
    const r = await insertRegistration(s.id, { consultantId: null });
    await page.goto(`/j/${r.token}`);
    await expect(page).toHaveURL(`${E2E.stubURL}/fallback/betul`);
  });

  test("silinmiş danışmanın kişileri varsayılan/yedek randevu linkine gider", async ({ page }) => {
    const c = await createConsultant({ bookingUrl: `${E2E.stubURL}/booking/silinen-danisman` });
    const s = await createSeminar({ startsInMin: -50, poolFallbackUrl: `${E2E.stubURL}/fallback/betul`, consultantIds: [c.id] });
    const r = await insertRegistration(s.id, { consultantId: c.id });
    await db.update(consultants).set({ deletedAt: new Date(), active: false }).where(eq(consultants.id, c.id));
    await page.goto(`/j/${r.token}`);
    await expect(page).toHaveURL(`${E2E.stubURL}/fallback/betul`);

    const s2 = await createSeminar({ startsInMin: -50 });
    const r2 = await insertRegistration(s2.id, { consultantId: c.id });
    await page.goto(`/j/${r2.token}`);
    await expect(page).toHaveURL(E2E.tenantBookingUrl);
  });

  test("panelde değiştirilen randevu linki daha önce paylaşılmış linklerde hemen geçerli olur", async ({ page }) => {
    const c = await createConsultant({ bookingUrl: `${E2E.stubURL}/booking/eski` });
    const s = await createSeminar({ startsInMin: -50 });
    const r = await insertRegistration(s.id, { consultantId: c.id });
    await page.goto(`/j/${r.token}`);
    await expect(page).toHaveURL(`${E2E.stubURL}/booking/eski`);
    await db.update(consultants).set({ bookingUrl: `${E2E.stubURL}/booking/yeni` }).where(eq(consultants.id, c.id));
    await page.goto(`/j/${r.token}`);
    await expect(page).toHaveURL(`${E2E.stubURL}/booking/yeni`);
  });

  test("bilinmeyen kişisel kod 404 verir", async ({ page }) => {
    const res = await page.goto("/j/yokboyle1");
    expect(res?.status()).toBe(404);
  });
});

test.describe("Danışman ve genel link aşamaları", () => {

  test("seminer sırasında kayıtsız kişi hızlı kayıt formunu görür, kayıt olunca doğrudan toplantıya girer", async ({ page }) => {
    const c = await createConsultant();
    const s = await createSeminar({ startsInMin: 5, consultantIds: [c.id] });
    const email = `hizli-${uid()}@e2e.test`;
    await page.goto(`/s/${s.slug}/${c.code}`);
    await expect(page.getByRole("button", { name: "Seminere katıl" })).toBeVisible();
    await expect(page.locator("#phone")).toHaveCount(0); // quick form: name + email only
    await fillRegistration(page, { email });
    await submitRegistration(page);
    await expect(page).toHaveURL(s.meetingUrl);
    const r = await registrationByEmail(s.id, email);
    expect(r!.consultantId).toBe(c.id);
    await waitForEmails(email, 1, "confirmation");
  });

  test("canlı 11 Ara vakası: linksiz kaydedilip başladıktan sonra toplantı linki eklenen seminerde kısa form toplantıya götürür", async ({ page }) => {
    const s = await createSeminar({ startsInMin: -25, meetingUrl: "" });
    await page.goto(`/s/${s.slug}`);
    await expect(page.getByRole("button", { name: "Seminere katıl" })).toBeVisible();

    // Admin adds the meeting link afterwards: quick form now leads straight into the meeting.
    const meetingUrl = `${E2E.stubURL}/meet/sonradan-${uid()}`;
    await db.update(seminars).set({ meetingUrl }).where(eq(seminars.id, s.id));
    const email = `gec-${uid()}@e2e.test`;
    await page.goto(`/s/${s.slug}`);
    await fillRegistration(page, { email });
    await submitRegistration(page);
    await expect(page).toHaveURL(meetingUrl);
    // Coming back on the same link later goes straight in, no form.
    await page.goto(`/s/${s.slug}`);
    await expect(page).toHaveURL(meetingUrl);
    expect(await registrationByEmail(s.id, email)).toBeTruthy();
  });

  test("admin saati değiştirince açık duran kişisel sayfa ve kayıt sayfası kendiliğinden yeni saate geçer (tıklama sayılmaz)", async ({ page, context }) => {
    const s = await createSeminar({ startsInMin: 60 * 24 });
    const r = await insertRegistration(s.id);
    await page.clock.install();
    await page.goto(`/j/${r.token}`);
    const fmt = (d: Date) => new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" }).format(d);
    await expect(page.getByText(fmt(s.startsAt)).first()).toBeVisible();
    const form = await context.newPage();
    await form.clock.install();
    await form.goto(`/s/${s.slug}`);
    await form.locator("#firstName").fill("Yazdığım");

    const newStart = new Date(s.startsAt.getTime() + 95 * 60_000);
    await db.update(seminars).set({ startsAt: newStart }).where(eq(seminars.id, s.id));
    await page.clock.runFor(75_000);
    await expect(page).toHaveURL(new RegExp(`/j/${r.token}\\?auto=1$`));
    await expect(page.getByText(fmt(newStart)).first()).toBeVisible();
    expect((await clicksOf(r.id)).map((c) => c.action)).toEqual(["info"]); // the reload is not a new visit

    await form.clock.runFor(75_000);
    await expect(form).toHaveURL(new RegExp(`/s/${s.slug}\\?auto=1$`));
    await expect(form.getByText(fmt(newStart)).first()).toBeVisible();
    await expect(form.locator("#firstName")).toHaveValue("Yazdığım"); // typed input survives
    const formClicks = (await db.select().from(linkClicks).where(eq(linkClicks.seminarId, s.id))).filter((c) => c.action === "form");
    expect(formClicks).toHaveLength(1);
  });

  test("kayıtlı kişi (çerezle) danışman linkine dönünce seminerden önce kişisel sayfasına, sırasında toplantıya gider", async ({ page }) => {
    const c = await createConsultant();
    const s = await createSeminar({ consultantIds: [c.id] });
    const email = `geri-${uid()}@e2e.test`;
    await page.goto(`/s/${s.slug}/${c.code}`);
    await fillRegistration(page, { email });
    await submitRegistration(page);
    await expect(page).toHaveURL(/\/j\//);
    const r = await registrationByEmail(s.id, email);
    await page.goto(`/s/${s.slug}/${c.code}`);
    await expect(page).toHaveURL(new RegExp(`/j/${r!.token}$`));
    await db.update(seminars).set({ startsAt: new Date(Date.now() + 5 * 60_000) }).where(eq(seminars.id, s.id));
    await page.goto(`/s/${s.slug}/${c.code}`);
    await expect(page).toHaveURL(s.meetingUrl);
  });

  test("kayıtlı kişi aynı e-postayla hızlı formu doldurursa (seminer sırasında) doğrudan toplantıya gider", async ({ page }) => {
    const s = await createSeminar({ startsInMin: 5 });
    const r = await insertRegistration(s.id);
    await page.goto(`/s/${s.slug}`);
    await fillRegistration(page, { email: r.email });
    await submitRegistration(page);
    await expect(page).toHaveURL(s.meetingUrl);
  });

  test("45. dakikadan sonra danışman linki o danışmanın randevu linkine, genel link varsayılana gider", async ({ page }) => {
    const c = await createConsultant({ bookingUrl: `${E2E.stubURL}/booking/danisman-${uid()}` });
    const s = await createSeminar({ startsInMin: -50, consultantIds: [c.id], defaultBookingUrl: `${E2E.stubURL}/booking/seminer` });
    await page.goto(`/s/${s.slug}/${c.code}`);
    await expect(page).toHaveURL(c.bookingUrl!);
    await page.goto(`/s/${s.slug}`);
    await expect(page).toHaveURL(`${E2E.stubURL}/booking/seminer`);
  });

  test("seminer bittikten sonra danışman linki bir sonraki yayındaki seminere (aynı danışman koduyla) gider", async ({ page }) => {
    const c = await createConsultant();
    // "next" = earliest upcoming published seminar of the tenant: archive leftovers of other tests first.
    await db.update(seminars).set({ status: "archived" }).where(eq(seminars.status, "published"));
    // no booking window and no WhatsApp channel: falls back to the next seminar
    const old = await createSeminar({ startsInMin: -3 * 60, consultantIds: [c.id], bookingKeepMinutes: 0 });
    const next = await createSeminar({ startsInMin: 30 * 24 * 60, consultantIds: [c.id] });
    await page.goto(`/s/${old.slug}/${c.code}`);
    await expect(page).toHaveURL(new RegExp(`/s/${next.slug}/${c.code}$`));
    await expect(page.getByRole("heading", { name: next.title })).toBeVisible();
  });

  test("silinmiş danışmanın linki genel link gibi çalışır (danışman adı görünmez)", async ({ page }) => {
    const c = await createConsultant({ name: `Silinen Kişi ${uid()}` });
    const s = await createSeminar({ consultantIds: [c.id] });
    await db.update(consultants).set({ deletedAt: new Date(), active: false }).where(eq(consultants.id, c.id));
    await page.goto(`/s/${s.slug}/${c.code}`);
    await expect(page).toHaveURL(new RegExp(`/s/${s.slug}$`));
    await expect(page.getByText(c.name)).toHaveCount(0);
  });

  test("link tıklamaları (açılma) panel istatistikleri için kaydedilir", async ({ page }) => {
    const c = await createConsultant();
    const s = await createSeminar({ consultantIds: [c.id] });
    await page.goto(`/s/${s.slug}/${c.code}`);
    await page.goto(`/s/${s.slug}/${c.code}`);
    const rows = await db.select().from(linkClicks).where(eq(linkClicks.seminarId, s.id));
    expect(rows.filter((r) => r.consultantId === c.id && r.action === "form" && r.linkType === "consultant")).toHaveLength(2);
  });
});

test.describe("Saat dilimleri", () => {
  test("İstanbul'dan kayıt olan kişi sayfada ve e-postada kendi saatini de görür", async ({ browser }) => {
    const ctx = await browser.newContext({ timezoneId: "Europe/Istanbul", locale: "tr-TR" });
    const page = await ctx.newPage();
    // 21 Dec 20:00 Berlin = 22:00 Istanbul
    const s = await createSeminar({ startsAt: new Date("2027-01-21T19:00:00Z") });
    await page.goto(`/s/${s.slug}`);
    await expect(page.getByText("Almanya saati").first()).toBeVisible();
    await expect(page.getByText(/Sizin saatinizle: .*22:00 \(Europe\/Istanbul\)/)).toBeVisible();
    await expect(page.getByText(/21 Ocak 2027 Perşembe 20:00/)).toBeVisible();

    const email = `ist-${uid()}@e2e.test`;
    await fillRegistration(page, { email });
    await submitRegistration(page);
    await expect(page).toHaveURL(/\/j\//);
    expect((await registrationByEmail(s.id, email))!.timezone).toBe("Europe/Istanbul");
    const [mail] = await waitForEmails(email, 1, "confirmation");
    expect(mail.htmlContent).toMatch(/20:00 \(Almanya saati\)/);
    expect(mail.htmlContent).toMatch(/22:00 \(Sizin saatinizle, Europe\/Istanbul\)/);
    await ctx.close();
  });

  test("Almanya'dan kayıt olan kişiye ikinci (yerel) saat gösterilmez", async ({ page }) => {
    const s = await createSeminar({ startsAt: new Date("2027-01-21T19:00:00Z") });
    await page.goto(`/s/${s.slug}`);
    await expect(page.getByText("Almanya saati").first()).toBeVisible();
    await expect(page.getByText("Sizin saatinizle")).toHaveCount(0);
  });

  test("yaz saati geçişi: Mart sonundaki seminer Almanya saatiyle doğru gösterilir", async ({ browser }) => {
    const ctx = await browser.newContext({ timezoneId: "America/New_York" });
    const page = await ctx.newPage();
    // 30 Mar 2027 20:00 CEST (UTC+2) = 18:00Z; New York (EDT, UTC-4) = 14:00
    const s = await createSeminar({ startsAt: new Date("2027-03-30T18:00:00Z") });
    await page.goto(`/s/${s.slug}`);
    await expect(page.getByText(/30 Mart 2027 Salı 20:00/)).toBeVisible();
    await expect(page.getByText(/14:00 \(America\/New_York\)/)).toBeVisible();
    await ctx.close();
  });
});

test.describe("Aynı cihazdan ikinci kayıt", () => {
  test("kayıtlı cihaz davet linkini açınca kişisel sayfaya gider; sayfada isim ve 'başka biri için yeni kayıt' var, o düğme formu açar ve ikinci kişi aynı danışmana kaydolur", async ({ page }) => {
    const s = await createSeminar({ startsInMin: 3 * 24 * 60 });
    const c = await createConsultant();
    const first = `ilk-${uid()}@e2e.test`;
    await page.goto(`/s/${s.slug}/${c.code}`);
    await fillRegistration(page, { firstName: "Ayşe", lastName: "Yılmaz", email: first });
    await submitRegistration(page);
    await page.waitForURL(/\/j\//);
    await expect(page.getByTestId("registered-as")).toContainText("Ayşe Y. olarak kayıtlısınız");

    // The same device opens the invite link again: the personal page, as before.
    await page.goto(`/s/${s.slug}/${c.code}`);
    await page.waitForURL(/\/j\//);
    const btn = page.getByRole("link", { name: /Başka biri için yeni kayıt/ });
    // The button uses Ayşe's invite link: the new person keeps the consultant and records Ayşe as inviter.
    const r1 = (await registrationByEmail(s.id, first))!;
    await expect(btn).toHaveAttribute("href", `/d/${r1.inviteCode}?new=1`);
    await btn.click();
    await expect(page.locator("#email")).toBeVisible();

    const second = `ikinci-${uid()}@e2e.test`;
    await fillRegistration(page, { firstName: "Mehmet", lastName: "Kaya", email: second });
    await submitRegistration(page);
    await page.waitForURL(/\/j\//);
    await expect(page.getByTestId("registered-as")).toContainText("Mehmet K. olarak kayıtlısınız");
    const r2 = await registrationByEmail(s.id, second);
    expect(r2?.consultantId).toBe(c.id);
    expect(r2?.invitedByRegistrationId).toBe(r1.id);
  });
});
