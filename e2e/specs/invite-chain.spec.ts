import { expect, test } from "@playwright/test";
import { adminLogin, createConsultant, createSeminar, fillRegistration, registrationByEmail, submitRegistration, uid } from "../helpers";

test.describe("Davet zinciri", () => {
  test("Ali → Mehmet → Hasan → Ayşe: herkes Ali'ye yazılır, davet eden kaydedilir ve panelde görünür", async ({ browser, page }) => {
    const ali = await createConsultant({ name: `Ali Danışman ${uid()}` });
    const s = await createSeminar({ consultantIds: [ali.id] });
    const id = uid();
    const mehmetMail = `mehmet-${id}@e2e.test`;

    // Mehmet registers with Ali's consultant link.
    await page.goto(`/s/${s.slug}/${ali.code}`);
    await fillRegistration(page, { firstName: "Mehmet", lastName: "Kaya", email: mehmetMail });
    await submitRegistration(page);
    await expect(page).toHaveURL(/\/j\/[a-z0-9]+\?welcome=1$/);
    const mehmet = (await registrationByEmail(s.id, mehmetMail))!;
    expect(mehmet.inviteCode).toBeTruthy();

    // His personal page offers his own invite link (not the personal one).
    const box = page.getByTestId("invite-box");
    await expect(box).toBeVisible();
    await expect(page.getByTestId("invite-link")).toHaveText(new RegExp(`/d/${mehmet.inviteCode}$`));
    await expect(box.getByRole("link", { name: "WhatsApp ile gönder" })).toHaveAttribute("href", new RegExp(`wa\\.me/\\?text=.*%2Fd%2F${mehmet.inviteCode}`));

    // Hasan opens Mehmet's invite link on his own phone: the registration form (with Ali's name), no countdown.
    const hasanCtx = await browser.newContext();
    const hp = await hasanCtx.newPage();
    await hp.goto(`/d/${mehmet.inviteCode}`);
    await expect(hp.getByRole("heading", { name: s.title })).toBeVisible();
    await expect(hp.getByText(ali.name).first()).toBeVisible();
    await expect(hp.locator("#email")).toBeVisible();
    const hasanMail = `hasan-${id}@e2e.test`;
    await fillRegistration(hp, { firstName: "Hasan", lastName: "Demir", email: hasanMail });
    await submitRegistration(hp);
    await expect(hp).toHaveURL(/\/j\/[a-z0-9]+\?welcome=1$/);
    const hasan = (await registrationByEmail(s.id, hasanMail))!;
    expect(hasan.consultantId).toBe(ali.id);
    expect(hasan.source).toBe("consultant_link");
    expect(hasan.invitedByRegistrationId).toBe(mehmet.id);

    // Second level: Ayşe through Hasan's link still belongs to Ali, invited by Hasan.
    const ayseCtx = await browser.newContext();
    const ap = await ayseCtx.newPage();
    await ap.goto(`/d/${hasan.inviteCode}`);
    const ayseMail = `ayse-${id}@e2e.test`;
    await fillRegistration(ap, { firstName: "Ayşe", lastName: "Yıldız", email: ayseMail });
    await submitRegistration(ap);
    await expect(ap).toHaveURL(/\/j\/[a-z0-9]+\?welcome=1$/);
    const ayse = (await registrationByEmail(s.id, ayseMail))!;
    expect(ayse.consultantId).toBe(ali.id);
    expect(ayse.invitedByRegistrationId).toBe(hasan.id);

    // Mehmet opening his own invite link again lands on his personal page (cookie), not a second form.
    await page.goto(`/d/${mehmet.inviteCode}`);
    await expect(page).toHaveURL(new RegExp(`/j/${mehmet.token}$`));
    await hasanCtx.close();
    await ayseCtx.close();

    // Admin: seminar list shows inviter and invite counts; lead page shows the chain.
    await adminLogin(page);
    await page.goto(`/admin/seminars/${s.id}`);
    const hasanRow = page.locator(`tr[data-registration="${hasan.id}"]`);
    await expect(hasanRow.getByTestId("invited-by")).toHaveText("Davet eden: Mehmet Kaya");
    await expect(hasanRow.getByTestId("invited-count")).toHaveText("1 kişi davet etti");
    await expect(page.locator(`tr[data-registration="${mehmet.id}"]`).getByTestId("invited-count")).toHaveText("1 kişi davet etti");
    await page.goto(`/admin/leads/${hasan.id}`);
    await expect(page.getByTestId("lead-invited-by")).toContainText("Mehmet Kaya");
    await expect(page.getByTestId("lead-invitees")).toContainText("Ayşe Yıldız");
    await page.goto(`/admin/consultants/${ali.id}`);
    await expect(page.locator(`[data-testid="consultant-registrant"][data-registration="${ayse.id}"]`).getByTestId("invited-by")).toHaveText("Davet eden: Hasan Demir");
  });

  test("havuzdan gelen birinin davet ettiği kişi yine havuza düşer", async ({ browser }) => {
    const c = await createConsultant();
    const s = await createSeminar({ consultantIds: [c.id] });
    const id = uid();
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    await p.goto(`/s/${s.slug}`);
    await fillRegistration(p, { email: `havuz-${id}@e2e.test` });
    await submitRegistration(p);
    await expect(p).toHaveURL(/\/j\//);
    const inviter = (await registrationByEmail(s.id, `havuz-${id}@e2e.test`))!;
    expect(inviter.source).toBe("pool");

    const ctx2 = await browser.newContext();
    const p2 = await ctx2.newPage();
    await p2.goto(`/d/${inviter.inviteCode}`);
    await fillRegistration(p2, { email: `havuz-arkadas-${id}@e2e.test` });
    await submitRegistration(p2);
    await expect(p2).toHaveURL(/\/j\//);
    const friend = (await registrationByEmail(s.id, `havuz-arkadas-${id}@e2e.test`))!;
    expect(friend.source).toBe("pool");
    expect(friend.invitedByRegistrationId).toBe(inviter.id);
    await ctx.close();
    await ctx2.close();
  });

  test("bilinmeyen davet kodu 404 verir", async ({ page }) => {
    const res = await page.goto("/d/yokboyle9");
    expect(res?.status()).toBe(404);
  });
});
