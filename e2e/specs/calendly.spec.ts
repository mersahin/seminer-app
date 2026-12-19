import { expect, test } from "@playwright/test";
import { createHmac } from "node:crypto";
import { E2E } from "../env";
import { adminLogin, createConsultant, createSeminar, insertRegistration } from "../helpers";

const post = (request: import("@playwright/test").APIRequestContext, body: object, sign = true) => {
  const raw = JSON.stringify(body);
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", E2E.calendlyKey).update(`${t}.${raw}`).digest("hex");
  return request.post("/api/calendly/webhook", { data: raw, headers: { "content-type": "application/json", ...(sign ? { "calendly-webhook-signature": `t=${t},v1=${sig}` } : {}) } });
};

test.describe("Calendly randevu takibi", () => {
  test("randevu linkine kayıt id'si eklenir, webhook randevuyu kayda yazar, iptal de işlenir", async ({ page, request }) => {
    const c = await createConsultant({ bookingUrl: "https://calendly.com/e2e-danisman/30dk" });
    const s = await createSeminar({ consultantIds: [c.id], startsInMin: -50 }); // booking stage
    const r = await insertRegistration(s.id, { consultantId: c.id, source: "consultant_link" });

    const res = await request.get(`/j/${r.token}`, { maxRedirects: 0 });
    const location = new URL(res.headers()["location"]);
    expect(location.hostname).toBe("calendly.com");
    expect(location.searchParams.get("utm_content")).toBe(r.id);

    expect((await post(request, { event: "invitee.created", payload: {} }, false)).status()).toBe(403);

    const created = await post(request, {
      event: "invitee.created",
      payload: { email: r.email, tracking: { utm_content: r.id }, scheduled_event: { start_time: "2030-01-15T09:00:00.000000Z" }, rescheduled: false },
    });
    expect(await created.json()).toMatchObject({ ok: true, matched: true });

    await adminLogin(page);
    await page.goto(`/admin/seminars/${s.id}`);
    await expect(page.locator(`[data-registration="${r.id}"]`).getByTestId("appointment-badge")).toBeVisible();
    await expect(page.locator(".card", { hasText: "Randevu alan" })).toContainText("1");

    await page.goto(`/admin/leads/${r.id}`);
    await expect(page.getByTestId("lead-appointment")).toContainText("Randevu alındı");
    await expect(page.getByText("Calendly'de randevu aldı")).toBeVisible();

    // a reschedule is not a cancel
    await post(request, { event: "invitee.canceled", payload: { email: r.email, tracking: { utm_content: r.id }, rescheduled: true } });
    await page.reload();
    await expect(page.getByTestId("lead-appointment")).toContainText("Randevu alındı");

    await post(request, { event: "invitee.canceled", payload: { email: r.email, tracking: { utm_content: r.id }, rescheduled: false } });
    await page.reload();
    await expect(page.getByTestId("lead-appointment")).toContainText("Randevu iptal");
  });

  test("link dışından alınan randevu e-postayla eşleşir, bilinmeyen adres sessizce geçilir", async ({ request }) => {
    const s = await createSeminar({ startsInMin: -50 });
    const r = await insertRegistration(s.id);
    expect(await (await post(request, { event: "invitee.created", payload: { email: r.email.toUpperCase(), tracking: {} } })).json()).toMatchObject({ matched: true });
    expect(await (await post(request, { event: "invitee.created", payload: { email: "kimse@yok.test", tracking: {} } })).json()).toMatchObject({ matched: false });
  });
});
