import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import * as schema from "../../src/db/schema";
import { adminLogin, createConsultant, createSeminar, db, insertRegistration, tenant, uid } from "../helpers";

const { consultants, linkClicks } = schema;

test.describe("Danışman sayfası: bu danışmanla gelenler", () => {
  test.beforeEach(async ({ page }) => adminLogin(page));

  test("kendi linki ve havuz kayıtları, katılım, seminer filtresi ve çapraz geçiş", async ({ page }) => {
    const t = await tenant();
    const c = await createConsultant();
    const other = await createConsultant();
    const s1 = await createSeminar({ title: `Danışman Görünümü A ${uid()}`, consultantIds: [c.id, other.id] });
    const s2 = await createSeminar({ title: `Danışman Görünümü B ${uid()}`, consultantIds: [c.id] });
    const own = await insertRegistration(s1.id, { consultantId: c.id, source: "consultant_link", firstName: "Kendi", lastName: `Linkli ${uid()}` });
    const pool = await insertRegistration(s1.id, { consultantId: c.id, source: "pool", firstName: "Havuz", lastName: `Atanan ${uid()}` });
    const later = await insertRegistration(s2.id, { consultantId: c.id, source: "consultant_link", firstName: "Ikinci", lastName: `Seminer ${uid()}` });
    const foreign = await insertRegistration(s1.id, { consultantId: other.id, source: "consultant_link", firstName: "Baska", lastName: `Danisman ${uid()}` });
    await db.insert(linkClicks).values([
      { tenantId: t.id, seminarId: s1.id, consultantId: c.id, registrationId: own.id, linkType: "personal", phase: "live", action: "meeting" },
      { tenantId: t.id, seminarId: s1.id, consultantId: c.id, registrationId: own.id, linkType: "personal", phase: "booking", action: "booking" },
    ]);

    // Registrants are grouped per seminar: one seminar opens at a time.
    await page.goto(`/admin/consultants/${c.id}?s=${s1.id}`);
    const rows = page.getByTestId("consultant-registrant");
    await expect(rows).toHaveCount(2);
    await expect(page.getByText(foreign.lastName)).toHaveCount(0);
    const ownRow = rows.filter({ hasText: own.lastName });
    await expect(ownRow).toContainText("Kendi linki");
    await expect(ownRow).toContainText("✓");
    await expect(rows.filter({ hasText: pool.lastName })).toContainText("Havuz");

    // Clicking another seminar opens it (and shows only its registrants); clicking it again closes it.
    const s2row = page.locator(`tr[data-testid="consultant-seminar"][data-seminar="${s2.id}"]`);
    await s2row.getByRole("link", { name: s2.title }).click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(later.lastName);
    await s2row.getByRole("link", { name: s2.title }).click();
    await expect(rows).toHaveCount(0);

    // Flat list over all seminars + seminar filter (select keeps its value after submit).
    await page.goto(`/admin/consultants/${c.id}?all=1`);
    await expect(rows).toHaveCount(3);
    await page.locator('select[name="s"]').selectOption(s2.id);
    await page.getByRole("button", { name: "Filtrele" }).click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(later.lastName);
    await expect(page.locator('select[name="s"]')).toHaveValue(s2.id);

    // Attendance + source filter via URL.
    await page.goto(`/admin/consultants/${c.id}?att=joined`);
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(own.lastName);
    await page.goto(`/admin/consultants/${c.id}?src=pool`);
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(pool.lastName);

    // Cross view: seminar page filtered to this consultant.
    await page.goto(`/admin/consultants/${c.id}?s=none`);
    await page.getByRole("row", { name: new RegExp(s1.title) }).getByRole("link", { name: /Seminer sayfasında/ }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/seminars/${s1.id}\\?c=${c.id}`));
    await expect(page.locator("#kayitlar")).toContainText(c.name);
    const table = page.locator("table").last();
    await expect(table).toContainText(own.lastName);
    await expect(table).toContainText(pool.lastName);
    await expect(table).not.toContainText(foreign.lastName);
  });

  test("silinen danışmanın sayfası kayıtlarıyla açılır", async ({ page }) => {
    const c = await createConsultant();
    const s = await createSeminar({ consultantIds: [c.id] });
    const r = await insertRegistration(s.id, { consultantId: c.id, source: "consultant_link" });
    await db.update(consultants).set({ deletedAt: new Date(), active: false }).where(eq(consultants.id, c.id));
    await page.goto(`/admin/consultants/${c.id}`);
    await expect(page.getByText("silindi", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Geri al" })).toBeVisible();
    await expect(page.getByTestId("consultant-registrant")).toContainText(r.lastName);
  });
});
