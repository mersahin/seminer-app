import { expect, test } from "@playwright/test";
import { and, eq } from "drizzle-orm";
import { consultants, seminarConsultants } from "../../src/db/schema";
import { adminLogin, createConsultant, createSeminar, db, insertRegistration, uid } from "../helpers";
import { E2E } from "../env";

/** Seminar-specific booking links (issue #67) and the compact list tools (issue #68). */
test.describe("Seminere özel randevu linki", () => {
  test("seminere özel link danışmanın varsayılanını geçer; silinince varsayılana döner", async ({ page }) => {
    const c = await createConsultant({ bookingUrl: `${E2E.stubURL}/booking/varsayilan-${uid()}` });
    const s = await createSeminar({ startsInMin: -50, consultantIds: [c.id] });
    const other = await createSeminar({ startsInMin: -50, consultantIds: [c.id] });
    const r = await insertRegistration(s.id, { consultantId: c.id });
    const r2 = await insertRegistration(other.id, { consultantId: c.id });

    await adminLogin(page);
    await page.goto(`/admin/seminars/${s.id}`);
    const section = page.getByTestId("seminar-booking-links");
    const row = section.locator(`tr[data-consultant="${c.id}"]`);
    await expect(row).toContainText("Danışmanın varsayılanı");

    // Invalid input keeps the form open with the text as typed.
    await row.getByRole("button", { name: "Bu seminere özel randevu linkini düzenle" }).click();
    const input = row.locator('input[name="bookingUrl"]');
    await input.fill("bu bir link değil");
    await row.getByRole("button", { name: "Kaydet" }).click();
    await expect(row.getByRole("alert")).toContainText("Geçerli bir link");
    await expect(input).toHaveValue("bu bir link değil");

    const special = `${E2E.stubURL}/booking/ozel-${uid()}`;
    await input.fill(special);
    await row.getByRole("button", { name: "Kaydet" }).click();
    await expect(row).toContainText("Bu seminere özel");

    const [sc] = await db.select().from(seminarConsultants).where(and(eq(seminarConsultants.seminarId, s.id), eq(seminarConsultants.consultantId, c.id)));
    expect(sc.bookingUrl).toBe(special);

    // Booking stage: this seminar uses the special link, the other seminar still the default.
    await page.goto(`/j/${r.token}`);
    await expect(page).toHaveURL(special);
    await page.goto(`/j/${r2.token}`);
    await expect(page).toHaveURL(c.bookingUrl!);
    // Consultant link of this seminar too.
    await page.goto(`/s/${s.slug}/${c.code}`);
    await expect(page).toHaveURL(special);

    // Clearing it falls back to the default.
    await page.goto(`/admin/seminars/${s.id}`);
    await row.getByRole("button", { name: "Bu seminere özel randevu linkini düzenle" }).click();
    await row.locator('input[name="bookingUrl"]').fill("");
    await row.getByRole("button", { name: "Kaydet" }).click();
    await expect(row).toContainText("Danışmanın varsayılanı");
    await page.goto(`/j/${r.token}`);
    await expect(page).toHaveURL(c.bookingUrl!);
  });

  test("danışman sayfasında varsayılan randevu linki en üstte, satır içinde değişir (https:// otomatik)", async ({ page }) => {
    const c = await createConsultant({ bookingUrl: null });
    const s = await createSeminar({ consultantIds: [c.id] });
    await adminLogin(page);
    await page.goto(`/admin/consultants/${c.id}`);
    const card = page.getByTestId("booking-card");
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: "Varsayılan randevu linkini düzenle" }).click();
    await card.locator('input[name="bookingUrl"]').fill("calendly.com/e2e-varsayilan");
    await card.getByRole("button", { name: "Kaydet" }).click();
    await expect(card).toContainText("calendly.com/e2e-varsayilan");
    const [row] = await db.select().from(consultants).where(eq(consultants.id, c.id));
    expect(row.bookingUrl).toBe("https://calendly.com/e2e-varsayilan");

    // Per-seminar link from the consultant page.
    const tr = page.locator("tr", { hasText: s.title }).first();
    await tr.getByRole("button", { name: "Bu seminere özel randevu linkini düzenle" }).click();
    await tr.locator('input[name="bookingUrl"]').fill("https://calendly.com/e2e-ozel");
    await tr.getByRole("button", { name: "Kaydet" }).click();
    await expect(tr).toContainText("calendly.com/e2e-ozel");
  });
});

test.describe("Kompakt listeler", () => {
  test("seminer kayıtları sayfalı, özet sayılar ve danışman filtresi çalışır", async ({ page }) => {
    const c = await createConsultant();
    const s = await createSeminar({ consultantIds: [c.id] });
    for (let i = 0; i < 53; i++) await insertRegistration(s.id, { consultantId: i < 3 ? c.id : null, firstName: `Sayfa${i}` });
    await adminLogin(page);
    await page.goto(`/admin/seminars/${s.id}`);
    const pager = page.getByTestId("pager").last();
    await expect(pager).toContainText("1–50 / 53");
    await pager.getByRole("link", { name: "2" }).click();
    await expect(page.getByTestId("pager").last()).toContainText("51–53 / 53");
    await expect(page.locator("tbody tr[data-registration]")).toHaveCount(3);

    await page.goto(`/admin/seminars/${s.id}`);
    await page.getByLabel("Danışmana göre filtrele").selectOption(c.id);
    await page.getByRole("button", { name: "Ara", exact: true }).click();
    await expect(page.getByTestId("filter-result")).toContainText("3");
    await expect(page.locator("tbody tr[data-registration]")).toHaveCount(3);
  });

  test("danışmanlar listesi: özet sayılar, arama ve randevu linki satır içinde", async ({ page }) => {
    const name = `Listeli ${uid()}`;
    const c = await createConsultant({ name, bookingUrl: null });
    await adminLogin(page);
    await page.goto(`/admin/consultants?q=${encodeURIComponent(name)}`);
    await expect(page.getByTestId("summary-chips")).toContainText("1toplam");
    const row = page.locator("tr", { hasText: name });
    await expect(row).toHaveCount(1);
    await row.getByRole("button", { name: "Varsayılan randevu linkini düzenle" }).click();
    await row.locator('input[name="bookingUrl"]').fill(`${E2E.stubURL}/booking/liste`);
    await row.getByRole("button", { name: "Kaydet" }).click();
    await expect(row).toContainText("booking/liste");
    const [db1] = await db.select().from(consultants).where(eq(consultants.id, c.id));
    expect(db1.bookingUrl).toBe(`${E2E.stubURL}/booking/liste`);
  });
});
