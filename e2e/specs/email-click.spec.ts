import { expect, test, type Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { seminars } from "../../src/db/schema";
import {
  clicksOf,
  createConsultant,
  createSeminar,
  db,
  fillRegistration,
  insertRegistration,
  registrationByEmail,
  runCron,
  setSeminarStart,
  submitRegistration,
  uid,
  waitForEmails,
  type CapturedEmail,
} from "../helpers";
import { E2E } from "../env";

/**
 * The email is opened in the browser exactly as it arrived (HTML from the test inbox)
 * and the button inside it is clicked like a person would.
 */
async function openEmail(page: Page, mail: CapturedEmail) {
  // Fresh window first: setContent keeps the old window, so timers of the previous app page
  // (countdown / auto-redirect on /j) would keep running over the email and could hide or replace it.
  await page.goto("about:blank");
  await page.setContent(mail.htmlContent);
}

test.describe("E-postadaki linke tıklama (gerçek akış)", () => {
  test("onay e-postası gelir, içindeki butona tıklanınca: önce geri sayım, seminerde toplantı, 45. dakikadan sonra danışmanın randevu sayfası", async ({ page }) => {
    const c = await createConsultant({ name: `Tıklama Danışmanı ${uid()}` });
    const s = await createSeminar({ consultantIds: [c.id] });
    const email = `tikla-${uid()}@e2e.test`;

    // 1) Register through the consultant link
    await page.goto(`/s/${s.slug}/${c.code}`);
    await fillRegistration(page, { email });
    await submitRegistration(page);
    await expect(page.getByText("Kaydınız tamamlandı!")).toBeVisible();
    const r = await registrationByEmail(s.id, email);
    await page.context().clearCookies(); // the email may be opened on another device

    // 2) Email arrived in the inbox
    const [mail] = await waitForEmails(email, 1, "confirmation");
    const button = () => page.getByRole("link", { name: "Seminere katıl" });

    // 3) Before the seminar: click -> personal page with countdown
    await openEmail(page, mail);
    await expect(button()).toHaveAttribute("href", `${E2E.baseURL}/j/${r!.token}`);
    await button().click();
    await expect(page).toHaveURL(`${E2E.baseURL}/j/${r!.token}`);
    await expect(page.getByText("Seminer girişine kalan süre")).toBeVisible();

    // 4) Seminar is live (starts in 5 min, meeting opened 10 min ago): same email button -> meeting
    await setSeminarStart(s.id, 5);
    await openEmail(page, mail);
    await button().click();
    await expect(page).toHaveURL(s.meetingUrl);

    // 5) 50th minute: same email button -> the consultant's booking page
    await setSeminarStart(s.id, -50);
    await openEmail(page, mail);
    await button().click();
    await expect(page).toHaveURL(c.bookingUrl!);

    // Every click was recorded for the stats (info -> meeting -> booking)
    expect((await clicksOf(r!.id)).map((x) => x.action)).toEqual(["info", "meeting", "booking"]);
  });

  test("hatırlatma e-postalarındaki butonlar tıklanınca doğru yere gider (1 saat kala, Başlıyoruz, Sizi bekliyoruz, Sizi göremedik)", async ({ page, request }) => {
    const c = await createConsultant({ name: `Hatırlatma Danışmanı ${uid()}` });

    const cases = [
      { kind: "reminder_1h", startsInMin: 60 - 10, button: "Seminere katıl", expect: "countdown" },
      { kind: "starting_now", startsInMin: 10, button: "Şimdi katıl", expect: "meeting" },
      { kind: "reminder_waiting", startsInMin: -12, button: "Hemen katıl", expect: "meeting" },
      { kind: "reminder_missed", startsInMin: -95, button: "Ücretsiz randevu al", expect: "booking" },
    ] as const;

    for (const k of cases) {
      const s = await createSeminar({ startsInMin: k.startsInMin, consultantIds: [c.id] });
      const r = await insertRegistration(s.id, { consultantId: c.id, createdMinAgo: 3 * 24 * 60 });
      await runCron(request);
      const [mail] = await waitForEmails(r.email, 1, k.kind);
      await openEmail(page, mail);
      const link = page.getByRole("link", { name: k.button }).first();
      await expect(link, k.kind).toHaveAttribute("href", `${E2E.baseURL}/j/${r.token}`);
      await link.click();
      if (k.expect === "countdown") await expect(page.getByText("Seminer girişine kalan süre"), k.kind).toBeVisible();
      if (k.expect === "meeting") await expect(page, k.kind).toHaveURL(s.meetingUrl);
      if (k.expect === "booking") await expect(page, k.kind).toHaveURL(c.bookingUrl!);
      await db.update(seminars).set({ status: "archived" }).where(eq(seminars.id, s.id)); // keep later cron runs clean
    }
  });

  test("e-postadaki Impressum ve Datenschutz linkleri açılır", async ({ page }) => {
    const s = await createSeminar();
    const email = `yasal-${uid()}@e2e.test`;
    await page.goto(`/s/${s.slug}`);
    await fillRegistration(page, { email });
    await submitRegistration(page);
    const [mail] = await waitForEmails(email, 1, "confirmation");
    await openEmail(page, mail);
    await page.getByRole("link", { name: "Impressum" }).click();
    await expect(page.getByRole("heading", { name: "Impressum" })).toBeVisible();
    await openEmail(page, mail);
    await page.getByRole("link", { name: "Datenschutz" }).click();
    await expect(page.getByRole("heading", { name: "Datenschutzerklärung" })).toBeVisible();
  });
});
