import { expect, test } from "@playwright/test";
import * as schema from "../../src/db/schema";
import { adminLogin, createConsultant, createSeminar, db, insertRegistration, tenant, uid } from "../helpers";

const { linkClicks, emailMessages, emailPreferences } = schema;

test.describe("Leadler", () => {
  test.beforeEach(async ({ page }) => adminLogin(page));

  test("aynı e-posta tek lead, geçmişi seminer, danışman, katılım ve izinlerle görünür", async ({ page }) => {
    const t = await tenant();
    const kamil = await createConsultant({ name: `Kamil ${uid()}` });
    const s1 = await createSeminar({ title: `Lead Seminer Eski ${uid()}`, consultantIds: [kamil.id] });
    const s2 = await createSeminar({ title: `Lead Seminer Yeni ${uid()}`, consultantIds: [kamil.id] });
    const last = `Lead${uid()}`;
    const email = `ahmet-${uid()}@e2e.test`;
    const phone = `+49176${Date.now().toString().slice(-7)}`;
    const r1 = await insertRegistration(s1.id, { email, firstName: "Ahmet", lastName: last, consultantId: kamil.id, source: "consultant_link", phone, contactConsent: true, marketingConsent: true, createdMinAgo: 60 * 24 * 10 });
    // Later registration with a different spelling of the address: still the same lead; no optional consent this time.
    const r2 = await insertRegistration(s2.id, { email: email.toUpperCase(), emailNormalized: email, firstName: "Ahmet", lastName: last, source: "pool", consultantId: kamil.id, phone, createdMinAgo: 60 });
    await db.insert(linkClicks).values({ tenantId: t.id, seminarId: s1.id, consultantId: kamil.id, registrationId: r1.id, linkType: "personal", phase: "live", action: "meeting" });
    await db.insert(emailMessages).values({ tenantId: t.id, registrationId: r2.id, kind: "confirmation", status: "delivered", toEmail: email, subject: "Kaydınız alındı", sentAt: new Date() });
    // Someone else with the same phone number.
    const sibling = await insertRegistration(s2.id, { firstName: "Ayse", lastName: `Kardes${uid()}`, phone });

    await page.goto(`/admin/leads?q=${encodeURIComponent(last)}`);
    const rows = page.getByTestId("lead-row");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(`${kamil.name} linki`);
    await expect(rows.first()).toContainText(s1.title);
    // Consent of the latest registration counts.
    await expect(rows.first().getByTestId("lead-consent")).toContainText("İzin yok");

    await page.goto(`/admin/leads?q=${encodeURIComponent(last)}&consent=contact`);
    await expect(rows).toHaveCount(0);
    await page.goto(`/admin/leads?q=${encodeURIComponent(last)}&att=joined&repeat=1&c=${kamil.id}`);
    await expect(rows).toHaveCount(1);

    await rows.first().getByRole("link", { name: `Ahmet ${last}` }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/leads/${r2.id}$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Ahmet ${last}`);
    await expect(page.getByTestId("lead-registration")).toHaveCount(2);
    const timeline = page.getByTestId("lead-timeline");
    await expect(timeline).toContainText("Toplantıya girdi");
    await expect(timeline).toContainText("Kayıt onayı");
    await expect(timeline.getByText("Kaydoldu")).toHaveCount(2);
    await expect(page.getByTestId("lead-same-phone")).toContainText(sibling.lastName);
    // Any registration id of the lead opens the same page.
    await page.goto(`/admin/leads/${r1.id}`);
    await expect(page.getByTestId("lead-registration")).toHaveCount(2);
  });

  test("abonelikten çıkan lead işaretlenir, bilinmeyen id 404", async ({ page }) => {
    const t = await tenant();
    const s = await createSeminar();
    const r = await insertRegistration(s.id, { contactConsent: true, whatsappConsent: true, phone: "+491701234567" });
    await db.insert(emailPreferences).values({ tenantId: t.id, emailNormalized: r.emailNormalized, unsubscribed: ["all"] });
    await page.goto(`/admin/leads?q=${encodeURIComponent(r.lastName)}`);
    await expect(page.getByTestId("lead-row").getByTestId("lead-consent")).toContainText("Abonelikten çıktı");
    await page.goto(`/admin/leads/${r.id}`);
    await expect(page.getByText("Çıktığı e-postalar: tüm e-postalar")).toBeVisible();
    const res = await page.goto("/admin/leads/00000000-0000-0000-0000-000000000000");
    expect(res?.status()).toBe(404);
  });
});
