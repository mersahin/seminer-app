import { expect, test, type Page } from "@playwright/test";
import { adminLogin, createConsultant, createSeminar, insertRegistration } from "../helpers";

/**
 * Responsive sweep: every admin and public page must fit a small phone (360px) without
 * horizontal page scrolling. Wide content (tables, code) has to scroll inside its own box.
 */
test.use({ viewport: { width: 360, height: 780 } });

/** Page-level overflow in px, plus the widest elements that stick out past the viewport (for the error message). */
async function overflowOf(page: Page) {
  return page.evaluate(() => {
    const de = document.documentElement;
    const vw = de.clientWidth;
    const culprits: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>("*"))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.right <= vw + 1) continue;
      // skip elements clipped by a scrolling/hidden ancestor
      let clipped = false;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if (ox !== "visible" && p.getBoundingClientRect().right <= vw + 1) {
          clipped = true;
          break;
        }
      }
      if (clipped) continue;
      const cls = typeof el.className === "string" ? el.className.slice(0, 80) : "";
      culprits.push(`${el.tagName.toLowerCase()}.${cls} → right ${Math.round(r.right)} "${(el.textContent ?? "").trim().slice(0, 30)}"`);
    }
    return { overflow: de.scrollWidth - vw, culprits: culprits.slice(0, 8) };
  });
}

test("admin ve herkese açık sayfalar 360px telefonda yatay taşmaz", async ({ page }) => {
  test.setTimeout(180_000);
  const c = await createConsultant({ name: "Danışman Uzunisimli Örnekoğlu", bookingUrl: "https://calendly.com/cok-uzun-bir-danisman-adi/ucretsiz-danisma-gorusmesi-30dk" });
  const s = await createSeminar({ consultantIds: [c.id], title: "Almanya'da Ev Almak: Kredi, Vergi ve Kira Getirisi Semineri" });
  let r = await insertRegistration(s.id, { source: "consultant_link", consultantId: c.id, phone: "+491701234567", email: "cok.uzun.bir.eposta.adresi.ornegi@ornek-alan-adi.example" });
  for (let d = 0; d < 6; d++) {
    for (let i = 0; i <= d; i++) r = await insertRegistration(s.id, { source: i % 3 ? "consultant_link" : "pool", consultantId: c.id, createdMinAgo: d * 24 * 60 + 5 });
  }

  const results: { url: string; overflow: number; culprits: string[] }[] = [];
  const check = async (url: string) => {
    await page.goto(url);
    await page.waitForLoadState("networkidle");
    results.push({ url, ...(await overflowOf(page)) });
  };

  for (const url of ["/", `/s/${s.slug}`, `/s/${s.slug}/${c.code}`, `/j/${r.token}`, `/d/${r.inviteCode}`, "/impressum", "/datenschutz", "/erstinformation", "/admin/login"]) await check(url);

  await adminLogin(page);
  for (const url of [
    "/admin",
    "/admin/seminars/new",
    `/admin/seminars/${s.id}`,
    `/admin/seminars/${s.id}/edit`,
    `/admin/seminars/${s.id}/emails`,
    `/admin/seminars/${s.id}/whatsapp`,
    "/admin/consultants",
    `/admin/consultants/${c.id}`,
    "/admin/inbox",
    "/admin/emails",
    "/admin/emails/edit?kind=confirmation",
    `/admin/seminars/${s.id}/emails/edit?kind=confirmation`,
    "/admin/emails/sent",
    "/admin/settings",
    "/admin/users",
    "/admin/logs",
    "/admin/backups",
    "/admin/changelog",
  ])
    await check(url);

  const bad = results.filter((x) => x.overflow > 0);
  expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
});
