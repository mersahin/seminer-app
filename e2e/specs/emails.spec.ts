import { expect, test } from "@playwright/test";
import {
  BRAND_FORBIDDEN,
  adminLogin,
  clicksOf,
  createConsultant,
  createSeminar,
  db,
  emailRowsOf,
  failNextEmails,
  fillRegistration,
  inbox,
  insertRegistration,
  registrationByEmail,
  runCron,
  submitRegistration,
  uid,
  waitForEmails,
} from "../helpers";
import { eq } from "drizzle-orm";
import { emailMessages } from "../../src/db/schema";
import { E2E } from "../env";

const H = 60;
const D = 24 * H;

/**
 * Reminder rules (src/lib/reminders.ts): due at start - beforeMin, sent up to graceMin later,
 * only to people who registered at least minLeadMin before it was due.
 * Each case places the seminar 10 minutes past the due time and backdates the registration.
 */
const reminders = [
  { kind: "reminder_5d", beforeMin: 5 * D, minLead: 12 * H, subject: "5 gün kaldı:" },
  { kind: "reminder_3d", beforeMin: 3 * D, minLead: 12 * H, subject: "3 gün sonra görüşüyoruz:" },
  { kind: "reminder_24h", beforeMin: 1 * D, minLead: 6 * H, subject: "Yarın:" },
  { kind: "reminder_1h", beforeMin: 1 * H, minLead: 60, subject: "1 saat sonra başlıyoruz:" },
] as const;

test.describe("Hatırlatma e-postaları (cron)", () => {
  for (const rule of reminders) {
    test(`${rule.kind}: zamanı gelince bir kez gider, tekrar çalışınca ikinci kez gitmez, geç kayıt olana gitmez`, async ({ request }) => {
      const s = await createSeminar({ startsInMin: rule.beforeMin - 10 });
      const early = await insertRegistration(s.id, { createdMinAgo: 10 + rule.minLead + 30 });
      const late = await insertRegistration(s.id, { createdMinAgo: 5 });

      await runCron(request);
      await runCron(request); // second run must not send again

      const mails = await waitForEmails(early.email, 1, rule.kind);
      expect(mails).toHaveLength(1);
      const m = mails[0];
      expect(m.subject).toBe(`${rule.subject} ${s.title}`);
      expect(m.htmlContent).toContain(`${E2E.baseURL}/j/${early.token}`);
      expect(m.htmlContent).not.toContain(s.meetingUrl);
      expect(m.htmlContent).not.toMatch(BRAND_FORBIDDEN);
      expect(m.attachment ?? []).toHaveLength(0); // ICS only with the confirmation
      if (rule.kind === "reminder_3d") expect(m.htmlContent).toContain(`${E2E.baseURL}/d/${early.inviteCode}`); // share link = own invite link
      expect((await inbox(late.email)).filter((x) => x.tags.includes(rule.kind))).toHaveLength(0);
      expect((await emailRowsOf(early.id)).filter((r) => r.kind === rule.kind && r.status === "sent")).toHaveLength(1);
    });
  }

  test("hatırlatma zamanı çoktan geçmişse (tolerans dışı) gönderilmez", async ({ request }) => {
    const s = await createSeminar({ startsInMin: 5 * D - 13 * H }); // 5-day reminder was due 13 h ago, grace 12 h
    const r = await insertRegistration(s.id, { createdMinAgo: 10 * D });
    await runCron(request);
    expect((await inbox(r.email)).filter((x) => x.tags.includes("reminder_5d"))).toHaveLength(0);
  });

  test("taslak seminere hatırlatma gitmez", async ({ request }) => {
    const s = await createSeminar({ startsInMin: 1 * H - 10, status: "draft" });
    const r = await insertRegistration(s.id, { createdMinAgo: 5 * D });
    await runCron(request);
    expect(await inbox(r.email)).toHaveLength(0);
  });

  test("'Başlıyoruz' e-postası toplantı açılınca gider (Şimdi katıl butonu kişisel linke)", async ({ request }) => {
    const s = await createSeminar({ startsInMin: 10 }); // opened 5 min ago
    const r = await insertRegistration(s.id, { createdMinAgo: 2 * D });
    await runCron(request);
    await runCron(request);
    const mails = await waitForEmails(r.email, 1, "starting_now");
    expect(mails).toHaveLength(1);
    expect(mails[0].subject).toBe(`Başlıyoruz: ${s.title}`);
    expect(mails[0].htmlContent).toContain("Şimdi katıl");
    expect(mails[0].htmlContent).toContain(`${E2E.baseURL}/j/${r.token}`);
  });

  test("katılmayanlara 'Sizi bekliyoruz' gider, toplantıya girmiş olana gitmez", async ({ request, page }) => {
    const s = await createSeminar({ startsInMin: -12 }); // waiting email 10 min after start (default)
    const absent = await insertRegistration(s.id, { createdMinAgo: 2 * D });
    const joined = await insertRegistration(s.id, { createdMinAgo: 2 * D });
    await page.goto(`/j/${joined.token}`); // live -> meeting click is logged
    await expect(page).toHaveURL(s.meetingUrl);
    expect((await clicksOf(joined.id)).map((c) => c.action)).toContain("meeting");

    await runCron(request);
    await runCron(request);
    const mails = await waitForEmails(absent.email, 1, "reminder_waiting");
    expect(mails).toHaveLength(1);
    expect(mails[0].subject).toBe(`Sizi bekliyoruz: ${s.title} başladı`);
    expect(mails[0].htmlContent).toContain(`${E2E.baseURL}/j/${absent.token}`);
    expect((await inbox(joined.email)).filter((x) => x.tags.includes("reminder_waiting"))).toHaveLength(0);
  });

  test("'Sizi bekliyoruz' seminerde kapatılmışsa gitmez", async ({ request }) => {
    const s = await createSeminar({ startsInMin: -12, waitingEmailAfterMin: null });
    const r = await insertRegistration(s.id, { createdMinAgo: 2 * D });
    await runCron(request);
    expect((await inbox(r.email)).filter((x) => x.tags.includes("reminder_waiting"))).toHaveLength(0);
  });

  test("seminer bitince katılmayanlara 'Sizi göremedik' gider; link randevu sayfasına götürür", async ({ request, page }) => {
    const c = await createConsultant({ bookingUrl: `${E2E.stubURL}/booking/gordum-${uid()}` });
    const s = await createSeminar({ startsInMin: -95, consultantIds: [c.id] });
    const r = await insertRegistration(s.id, { consultantId: c.id, createdMinAgo: 2 * D });
    await runCron(request);
    const [m] = await waitForEmails(r.email, 1, "reminder_missed");
    expect(m.subject).toBe(`Sizi seminerde göremedik: ${s.title}`);
    expect(m.htmlContent).toContain("Ücretsiz randevu al");
    const link = m.htmlContent.match(/href="([^"]+\/j\/[^"]+)"/)![1];
    await page.goto(link);
    await expect(page).toHaveURL(c.bookingUrl!);
  });

  test("'Sizi göremedik' ertesi gün saati girilmişse o saate kadar beklenir, saat gelince gider", async ({ request }) => {
    // Seminar started 25 h ago (Berlin): its "next day" is today (except right after local midnight).
    const berlin = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
    const hour = Number(berlin(new Date()).slice(0, 2));
    test.skip(hour < 2 || hour >= 22, "needs a Berlin time with room on both sides");
    const past = berlin(new Date(Date.now() - 30 * 60_000));
    const future = berlin(new Date(Date.now() + 90 * 60_000));
    const waiting = await createSeminar({ startsInMin: -25 * 60, missedEmailNextDayAt: future, timezone: "Europe/Berlin" });
    const due = await createSeminar({ startsInMin: -25 * 60, missedEmailNextDayAt: past, timezone: "Europe/Berlin" });
    const r1 = await insertRegistration(waiting.id, { createdMinAgo: 2 * D });
    const r2 = await insertRegistration(due.id, { createdMinAgo: 2 * D });
    await runCron(request);
    const [m] = await waitForEmails(r2.email, 1, "reminder_missed");
    expect(m.subject).toBe(`Sizi seminerde göremedik: ${due.title}`);
    expect((await inbox(r1.email)).filter((x) => x.tags.includes("reminder_missed"))).toHaveLength(0);
  });

  test("'Sizi bekliyoruz' 0 dakika: başlangıç anında girmeyenlere gider", async ({ request }) => {
    const s = await createSeminar({ startsInMin: -1, waitingEmailAfterMin: 0 });
    const r = await insertRegistration(s.id, { createdMinAgo: 2 * D });
    await runCron(request);
    await waitForEmails(r.email, 1, "reminder_waiting");
  });

  test("cron uç noktası şifresiz çağrılamaz", async ({ request }) => {
    expect((await request.get("/api/cron/reminders")).status()).toBe(403);
    expect((await request.get("/api/cron/reminders", { headers: { authorization: "Bearer yanlis" } })).status()).toBe(403);
  });
});

test.describe("E-posta gönderim hataları ve admin", () => {
  test("Brevo hata verirse kayıt yine tamamlanır, e-posta 'failed' görünür; admin tekrar gönderebilir", async ({ page }) => {
    const s = await createSeminar();
    const email = `hata-${uid()}@e2e.test`;
    await failNextEmails(1);
    await page.goto(`/s/${s.slug}`);
    await fillRegistration(page, { email });
    await submitRegistration(page);
    await expect(page.getByText("Kaydınız tamamlandı!")).toBeVisible();
    const r = await registrationByEmail(s.id, email);
    expect((await emailRowsOf(r!.id)).map((x) => x.status)).toEqual(["failed"]);
    expect(await inbox(email)).toHaveLength(0);

    await adminLogin(page);
    await page.goto(`/admin/seminars/${s.id}`);
    const row = page.locator("tr", { hasText: email });
    await expect(row.getByText("failed")).toBeVisible();
    await row.getByRole("button", { name: "Maili yeniden gönder" }).click();
    const [m] = await waitForEmails(email, 1, "resend");
    expect(m.attachment?.[0].name).toBe("seminer.ics");
    await expect(page.locator("tr", { hasText: email }).getByText("sent")).toBeVisible();
  });

  test("Brevo webhook teslim ve açılma durumlarını işler; yanlış şifreyle reddedilir", async ({ page, request }) => {
    const s = await createSeminar();
    const email = `webhook-${uid()}@e2e.test`;
    await page.goto(`/s/${s.slug}`);
    await fillRegistration(page, { email });
    await submitRegistration(page);
    const [m] = await waitForEmails(email, 1, "confirmation");
    const r = await registrationByEmail(s.id, email);

    expect((await request.post(`/api/brevo/webhook?secret=yanlis`, { data: { event: "delivered", "message-id": m.messageId } })).status()).toBe(403);
    const ok = await request.post(`/api/brevo/webhook?secret=${E2E.webhookSecret}`, {
      data: [
        { event: "delivered", "message-id": m.messageId },
        { event: "unique_opened", "message-id": m.messageId },
      ],
    });
    expect(ok.status()).toBe(200);
    const [row] = await emailRowsOf(r!.id);
    expect(row.deliveredAt).toBeTruthy();
    expect(row.openedAt).toBeTruthy();
    expect(row.status).toBe("opened");
  });

  test("SMTP2GO webhook teslim/iade durumlarını email_id ile işler (JSON ve form), sırası karışsa da geri gitmez", async ({ page, request }) => {
    const s = await createSeminar();
    const email = `smtp2go-${uid()}@e2e.test`;
    await page.goto(`/s/${s.slug}`);
    await fillRegistration(page, { email });
    await submitRegistration(page);
    await waitForEmails(email, 1, "confirmation");
    const r = await registrationByEmail(s.id, email);
    // As if SMTP2GO had sent it: the send API returns email_id, stored as provider_message_id.
    const emailId = `1v${uid()}-${uid()}-Ab`;
    await db.update(emailMessages).set({ providerMessageId: emailId }).where(eq(emailMessages.registrationId, r!.id));
    const url = `/api/smtp2go/webhook?secret=${E2E.webhookSecret}`;

    expect((await request.post(`/api/smtp2go/webhook?secret=yanlis`, { data: { event: "delivered", email_id: emailId } })).status()).toBe(403);
    // processed is ignored; delivered as form-encoded (one of SMTP2GO's two body formats).
    expect((await request.post(url, { data: { event: "processed", email_id: emailId } })).status()).toBe(200);
    expect((await request.post(url, { form: { event: "delivered", email_id: emailId, rcpt: email, time: "2026-12-12T06:00:00Z" } })).status()).toBe(200);
    let [row] = await emailRowsOf(r!.id);
    expect(row.status).toBe("delivered");
    expect(row.deliveredAt?.toISOString()).toBe("2026-12-12T06:00:00.000Z");

    // A late soft bounce must not hide the delivery; a spam complaint always shows.
    await request.post(url, { data: { event: "bounce", bounce: "soft", email_id: emailId } });
    [row] = await emailRowsOf(r!.id);
    expect(row.status).toBe("delivered");
    await request.post(url, { data: { event: "spam", email_id: emailId } });
    [row] = await emailRowsOf(r!.id);
    expect(row.status).toBe("spam");

    await adminLogin(page);
    await page.goto(`/admin/emails/sent?status=problem`);
    await expect(page.locator("tr", { hasText: email }).getByText("Spam bildirildi")).toBeVisible();
    await page.locator("tr", { hasText: email }).getByRole("link", { name: "Görüntüle" }).click();
    await page.waitForURL(/\/admin\/emails\/sent\/[0-9a-f-]{36}$/);
    await expect(page.getByText(/· SMTP2GO/)).toBeVisible();
  });

  test("SMTP2GO hard bounce kalıcı iade olarak görünür", async ({ page, request }) => {
    const s = await createSeminar();
    const email = `smtp2go-hb-${uid()}@e2e.test`;
    await page.goto(`/s/${s.slug}`);
    await fillRegistration(page, { email });
    await submitRegistration(page);
    await waitForEmails(email, 1, "confirmation");
    const r = await registrationByEmail(s.id, email);
    const emailId = `1v${uid()}-${uid()}-Hb`;
    await db.update(emailMessages).set({ providerMessageId: emailId }).where(eq(emailMessages.registrationId, r!.id));
    await request.post(`/api/smtp2go/webhook?secret=${E2E.webhookSecret}`, { data: { event: "bounce", bounce: "hard", email_id: emailId, host: "mx.example" } });
    const [row] = await emailRowsOf(r!.id);
    expect(row.status).toBe("hard_bounce");
  });
});
