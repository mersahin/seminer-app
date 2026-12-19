import { expect, test, type Page } from "@playwright/test";
import { desc } from "drizzle-orm";
import { emailMessages, inboxMessages } from "../../src/db/schema";
import { adminLogin, createConsultant, createSeminar, db, insertRegistration } from "../helpers";

/**
 * Responsive sweep: every admin and public page must fit a small phone (320px and 360px) without
 * horizontal page scrolling. Wide content (tables, code) has to scroll inside its own box.
 */
const WIDTHS = [320, 360];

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
    // iOS Safari zooms into focused fields under 16px and the page slides sideways
    const smallFields = Array.from(document.querySelectorAll<HTMLElement>("input, select, textarea"))
      .filter((el) => !["checkbox", "radio", "hidden", "range", "color", "file", "submit", "button"].includes((el as HTMLInputElement).type))
      .filter((el) => el.getClientRects().length > 0 && parseFloat(getComputedStyle(el).fontSize) < 16)
      .map((el) => `${el.tagName.toLowerCase()}[name=${(el as HTMLInputElement).name}] ${getComputedStyle(el).fontSize}`);
    return { overflow: de.scrollWidth - vw, culprits: culprits.slice(0, 8), smallFields: smallFields.slice(0, 5) };
  });
}

test("admin ve herkese açık sayfalar 320px ve 360px telefonda yatay taşmaz, form alanları iOS'ta yakınlaştırmaz", async ({ page }) => {
  test.setTimeout(300_000);
  const c = await createConsultant({ name: "Danışman Uzunisimli Örnekoğlu", bookingUrl: "https://calendly.com/cok-uzun-bir-danisman-adi/ucretsiz-danisma-gorusmesi-30dk" });
  const s = await createSeminar({ consultantIds: [c.id], title: "Almanya'da Ev Almak: Kredi, Vergi ve Kira Getirisi Semineri" });
  let r = await insertRegistration(s.id, { source: "consultant_link", consultantId: c.id, phone: "+491701234567", email: "cok.uzun.bir.eposta.adresi.ornegi.ve.daha.uzunu@ornek-alan-adi-cok-uzun.example" });
  const firstReg = r;
  for (let d = 0; d < 6; d++) {
    for (let i = 0; i <= d; i++) r = await insertRegistration(s.id, { source: i % 3 ? "consultant_link" : "pool", consultantId: c.id, createdMinAgo: d * 24 * 60 + 5 });
  }

  const results: { url: string; overflow: number; culprits: string[]; smallFields: string[] }[] = [];
  const check = async (url: string) => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 780 });
      await page.goto(url);
      await page.waitForLoadState("networkidle");
      results.push({ url: `${width}px ${url}`, ...(await overflowOf(page)) });
    }
  };

  for (const url of ["/", `/s/${s.slug}`, `/s/${s.slug}/${c.code}`, `/j/${r.token}`, `/d/${r.inviteCode}`, "/impressum", "/datenschutz", "/erstinformation", "/admin/login"]) await check(url);

  await adminLogin(page);
  const [inbox] = await db.select({ id: inboxMessages.id }).from(inboxMessages).orderBy(desc(inboxMessages.createdAt)).limit(1);
  const [sent] = await db.select({ id: emailMessages.id }).from(emailMessages).orderBy(desc(emailMessages.createdAt)).limit(1);
  for (const url of [
    "/admin",
    "/admin/seminars/new",
    `/admin/seminars/${s.id}`,
    `/admin/seminars/${s.id}/edit`,
    `/admin/seminars/${s.id}/emails`,
    `/admin/seminars/${s.id}/whatsapp`,
    "/admin/consultants",
    `/admin/consultants/${c.id}`,
    "/admin/leads",
    `/admin/leads/${firstReg.id}`,
    "/admin/inbox",
    ...(inbox ? [`/admin/inbox/${inbox.id}`] : []),
    "/admin/emails",
    "/admin/emails/edit?kind=confirmation",
    `/admin/seminars/${s.id}/emails/edit?kind=confirmation`,
    "/admin/emails/sent",
    ...(sent ? [`/admin/emails/sent/${sent.id}`] : []),
    "/admin/settings",
    "/admin/users",
    "/admin/logs",
    "/admin/backups",
    "/admin/changelog",
  ])
    await check(url);

  const bad = results.filter((x) => x.overflow > 0 || x.smallFields.length > 0);
  expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
});
