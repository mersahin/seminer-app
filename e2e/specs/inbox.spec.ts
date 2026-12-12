import { expect, test } from "@playwright/test";
import { E2E } from "../env";
import { adminLogin, createSeminar, insertRegistration, uid, waitForEmails } from "../helpers";

const raw = (h: Record<string, string>, body: string) =>
  Object.entries(h)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\r\n") + `\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${body}\r\n`;

test.describe("Gelen kutusu (info@)", () => {
  test("gelen e-posta kaydedilir, kayıtlı kişiyle eşleşir, panelden cevaplanır", async ({ page, request }) => {
    const id = uid();
    const s = await createSeminar({ title: `Gelen Kutusu Semineri ${id}`, startsInMin: 600 });
    const email = `soran-${id}@e2e.test`;
    await insertRegistration(s.id, { email, firstName: "Ayşe", lastName: `Soru${id}` });

    // What the Worker's email handler does for a mail to info@.
    const subject = `Seminer hakkında soru ${id}`;
    const res = await request.post("/api/cron/inbound", {
      headers: { authorization: `Bearer ${E2E.cronSecret}`, "x-envelope-from": email, "x-envelope-to": E2E.senderEmail },
      data: raw({ From: `"Ayşe" <${email}>`, To: E2E.senderEmail, Subject: subject, "Message-ID": `<q-${id}@e2e.test>` }, "Merhaba, linke tıklayamıyorum."),
    });
    expect(res.status()).toBe(200);
    const stored = (await res.json()) as { id: string; threadId: string; forwardTo: string[] };
    const put = await request.put("/api/cron/inbound", {
      headers: { authorization: `Bearer ${E2E.cronSecret}` },
      data: { id: stored.id, forwardedTo: ["ekip@e2e.test"], error: null },
    });
    expect(put.status()).toBe(200);

    await adminLogin(page);
    await page.goto("/admin/inbox");
    const row = page.getByRole("row").filter({ hasText: subject });
    await expect(row).toContainText("Kayıtlı katılımcı");
    await expect(row).toContainText("yeni");
    await row.getByRole("link", { name: subject }).click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
    await expect(page.getByText(`Soru${id}`)).toBeVisible();
    await expect(page.getByRole("link", { name: s.title })).toBeVisible();
    await expect(page.getByText("İletildi: ekip@e2e.test")).toBeVisible();

    await page.getByRole("textbox").fill("Merhaba Ayşe, linki tekrar gönderiyoruz.");
    await page.getByRole("button", { name: "Gönder", exact: true }).click();
    await expect(page.getByText("Cevap gönderildi.")).toBeVisible();
    const [sent] = await waitForEmails(email, 1, "inbox_reply");
    expect(sent.subject).toBe(`Re: ${subject}`);
    expect(sent.textContent).toContain("linke tıklayamıyorum");
  });

  test("eski e-postalar .eml olarak içe aktarılır, başka adrese gidenler atlanır", async ({ page }) => {
    const id = uid();
    const subject = `Eski e-posta ${id}`;
    const eml = raw({ From: `eski-${id}@e2e.test`, To: E2E.senderEmail, Subject: subject, "Message-ID": `<old-${id}@e2e.test>`, Date: "Mon, 07 Dec 2026 09:00:00 +0100" }, "Eski bir soru.");
    const other = raw({ From: `x-${id}@e2e.test`, To: "baska@e2e.test", Subject: `Özel ${id}`, "Message-ID": `<other-${id}@e2e.test>` }, "Özel.");
    await adminLogin(page);
    await page.goto("/admin/inbox");
    await page.getByText("Eski e-postaları içe aktar").click();
    await page.locator('input[type="file"][name="files"]').setInputFiles([
      { name: "a.eml", mimeType: "message/rfc822", buffer: Buffer.from(eml) },
      { name: "b.eml", mimeType: "message/rfc822", buffer: Buffer.from(other) },
    ]);
    await page.getByRole("button", { name: "İçe aktar" }).click();
    await expect(page.getByText("İçe aktarıldı: 1 e-posta. Zaten vardı: 0. Başka adrese gittiği için atlandı: 1.")).toBeVisible();
    await expect(page.getByRole("link", { name: subject })).toBeVisible();
    await expect(page.getByText(`Özel ${id}`)).toHaveCount(0);
  });
});
