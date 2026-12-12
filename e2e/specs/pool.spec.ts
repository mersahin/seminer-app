import { expect, test } from "@playwright/test";
import { and, eq } from "drizzle-orm";
import { seminarConsultants } from "../../src/db/schema";
import {
  adminLogin,
  createConsultant,
  createSeminar,
  db,
  fillRegistration,
  registrationByEmail,
  registrationsOf,
  submitRegistration,
  uid,
} from "../helpers";

async function registerViaForm(page: import("@playwright/test").Page, path: string, email: string) {
  await page.context().clearCookies();
  await page.goto(path);
  await fillRegistration(page, { email });
  await submitRegistration(page);
  await expect(page).toHaveURL(/\/j\//);
}

test.describe("Havuz dağıtımı", () => {
  test("adil dağıtım: ağırlık ve danışmanın kendi linkinden gelen kayıtlar hesaba katılır", async ({ page }) => {
    const a = await createConsultant({ name: "A Danışman", weight: 1 });
    const b = await createConsultant({ name: "B Danışman", weight: 2 });
    const c = await createConsultant({ name: "C Danışman", weight: 1 });
    const s = await createSeminar({ consultantIds: [a.id, b.id, c.id] });

    // C already brought 2 people with own link -> C should get fewer pool registrations.
    await registerViaForm(page, `/s/${s.slug}/${c.code}`, `c-own1-${uid()}@e2e.test`);
    await registerViaForm(page, `/s/${s.slug}/${c.code}`, `c-own2-${uid()}@e2e.test`);
    for (let i = 0; i < 6; i++) await registerViaForm(page, `/s/${s.slug}`, `pool-${i}-${uid()}@e2e.test`);

    const regs = await registrationsOf(s.id);
    const total = (id: string) => regs.filter((r) => r.consultantId === id).length;
    const pool = (id: string) => regs.filter((r) => r.consultantId === id && r.source === "pool").length;
    expect(regs).toHaveLength(8);
    // Load = total / weight must end balanced: A=2/1, B=4/2, C=2/1.
    expect([total(a.id), total(b.id), total(c.id)]).toEqual([2, 4, 2]);
    expect([pool(a.id), pool(b.id), pool(c.id)]).toEqual([2, 4, 0]);
  });

  test("kapasitesi dolan ve havuz dışı bırakılan danışman havuzdan kayıt almaz", async ({ page }) => {
    const a = await createConsultant();
    const b = await createConsultant();
    const c = await createConsultant();
    const s = await createSeminar({ consultantIds: [a.id, b.id, c.id] });
    await db.update(seminarConsultants).set({ capacity: 1 }).where(and(eq(seminarConsultants.seminarId, s.id), eq(seminarConsultants.consultantId, a.id)));
    await db.update(seminarConsultants).set({ inPool: false }).where(and(eq(seminarConsultants.seminarId, s.id), eq(seminarConsultants.consultantId, c.id)));
    for (let i = 0; i < 4; i++) await registerViaForm(page, `/s/${s.slug}`, `kap-${i}-${uid()}@e2e.test`);
    const regs = await registrationsOf(s.id);
    expect(regs.filter((r) => r.consultantId === a.id)).toHaveLength(1);
    expect(regs.filter((r) => r.consultantId === b.id)).toHaveLength(3);
    expect(regs.filter((r) => r.consultantId === c.id)).toHaveLength(0);
  });

  test("eşzamanlı 10 kayıt: hepsi kaydedilir ve dağıtım dengeli kalır", async ({ browser }) => {
    const a = await createConsultant();
    const b = await createConsultant();
    const s = await createSeminar({ consultantIds: [a.id, b.id] });
    await Promise.all(
      Array.from({ length: 10 }, async (_, i) => {
        const ctx = await browser.newContext();
        const p = await ctx.newPage();
        await p.goto(`/s/${s.slug}`);
        await fillRegistration(p, { email: `paralel-${i}-${uid()}@e2e.test` });
        await submitRegistration(p);
        await expect(p).toHaveURL(/\/j\//, { timeout: 30_000 });
        await ctx.close();
      }),
    );
    const regs = await registrationsOf(s.id);
    expect(regs).toHaveLength(10);
    expect(regs.filter((r) => r.consultantId === a.id)).toHaveLength(5);
    expect(regs.filter((r) => r.consultantId === b.id)).toHaveLength(5);
  });

  test("manuel dağıtım: genel linkten gelen atanmamış kalır, admin panelden toplu atar ve geri alır", async ({ page }) => {
    const a = await createConsultant({ name: `Manuel Ayşe ${uid()}` });
    const s = await createSeminar({ consultantIds: [a.id], distributionMode: "manual" });
    const e1 = `manuel1-${uid()}@e2e.test`;
    const e2 = `manuel2-${uid()}@e2e.test`;
    await registerViaForm(page, `/s/${s.slug}`, e1);
    await registerViaForm(page, `/s/${s.slug}`, e2);
    expect((await registrationByEmail(s.id, e1))!.consultantId).toBeNull();

    await adminLogin(page);
    await page.goto(`/admin/seminars/${s.id}`);
    await expect(page.getByText("2 kayıt atanmamış.")).toBeVisible();
    await page.getByRole("link", { name: "Atanmamışları göster ve ata" }).click();
    await page.getByRole("checkbox", { name: /Ayşe Yılmaz seç/ }).first().check();
    await page.getByRole("checkbox", { name: /Ayşe Yılmaz seç/ }).nth(1).check();
    await page.locator('#bulk-assign select[name="consultantId"]').selectOption(a.id);
    await page.locator("#bulk-assign").getByRole("button", { name: "Ata" }).click();
    await expect(page.getByText("kayıt atanmamış.")).toHaveCount(0);
    expect((await registrationByEmail(s.id, e1))!.consultantId).toBe(a.id);
    expect((await registrationByEmail(s.id, e2))!.consultantId).toBe(a.id);

    // Undo for one registration: back to the pool (unassigned).
    await page.goto(`/admin/seminars/${s.id}`);
    await page.getByRole("checkbox", { name: /Ayşe Yılmaz seç/ }).first().check();
    await page.locator('#bulk-assign select[name="consultantId"]').selectOption("none");
    await page.locator("#bulk-assign").getByRole("button", { name: "Ata" }).click();
    await expect(page.getByText("1 kayıt atanmamış.")).toBeVisible();
  });

  test("admin tek bir kaydı başka danışmana taşıyabilir", async ({ page }) => {
    const a = await createConsultant({ name: `Taşı A ${uid()}` });
    const b = await createConsultant({ name: `Taşı B ${uid()}` });
    const s = await createSeminar({ consultantIds: [a.id, b.id] });
    const email = `tasi-${uid()}@e2e.test`;
    await registerViaForm(page, `/s/${s.slug}/${a.code}`, email);
    await adminLogin(page);
    await page.goto(`/admin/seminars/${s.id}`);
    const row = page.locator("tr", { hasText: email });
    await row.getByRole("button", { name: /danışmanı değiştir/i }).click();
    await row.locator('select[name="consultantId"]').selectOption(b.id);
    await row.getByRole("button", { name: "Kaydet" }).click();
    await expect.poll(async () => (await registrationByEmail(s.id, email))!.consultantId).toBe(b.id);
    // Back to text view with the new name; Esc closes the editor without saving.
    await expect(row.locator('select[name="consultantId"]')).toHaveCount(0);
    await expect(row.getByRole("button", { name: /danışmanı değiştir/i })).toContainText(b.name);
    await row.getByRole("button", { name: /danışmanı değiştir/i }).click();
    await row.locator('select[name="consultantId"]').selectOption(a.id);
    await page.keyboard.press("Escape");
    await expect(row.locator('select[name="consultantId"]')).toHaveCount(0);
    expect((await registrationByEmail(s.id, email))!.consultantId).toBe(b.id);
  });

  test("havuz sütunu: yazı olarak görünür, kalemle havuz ve limit değiştirilir", async ({ page }) => {
    const a = await createConsultant({ name: `Havuz ${uid()}` });
    const s = await createSeminar({ consultantIds: [a.id] });
    await adminLogin(page);
    await page.goto(`/admin/seminars/${s.id}`);
    const row = page.locator("tr", { hasText: a.name });
    const edit = row.getByRole("button", { name: /havuz ayarını değiştir/i });
    await expect(edit).toContainText("Havuzda");
    await edit.click();
    await row.locator('input[name="capacity"]').fill("2");
    await row.getByRole("button", { name: "Kaydet" }).click();
    await expect(edit).toContainText("en fazla 2");
    const sc = async () =>
      (await db.select().from(seminarConsultants).where(and(eq(seminarConsultants.seminarId, s.id), eq(seminarConsultants.consultantId, a.id))))[0];
    expect((await sc()).capacity).toBe(2);
    await edit.click();
    await row.getByLabel("Havuzdan alsın").uncheck();
    await row.getByRole("button", { name: "Kaydet" }).click();
    await expect(edit).toContainText("Havuz dışı");
    expect((await sc()).inPool).toBe(false);
  });
});
