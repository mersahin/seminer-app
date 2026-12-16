import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/db/schema";
import { E2E } from "./env";

const { consultants, emailMessages, linkClicks, registrations, seminarConsultants, seminars, tenants } = schema;

// ---------- database (fixtures and assertions) ----------

const client = postgres(E2E.databaseUrl, { max: 3, onnotice: () => {} });
export const db = drizzle(client, { schema });

const MIN = 60_000;
let seq = 0;
/** Unique suffix per call so tests never collide (shared DB, serial run). */
export const uid = () => `${Date.now().toString(36)}${(++seq).toString(36)}`;

export async function tenant() {
  const [t] = await db.select().from(tenants).where(eq(tenants.slug, "default")).limit(1);
  return t;
}

export async function createConsultant(over: Partial<typeof consultants.$inferInsert> = {}) {
  const t = await tenant();
  const id = uid();
  const [c] = await db
    .insert(consultants)
    .values({ tenantId: t.id, name: `Danışman ${id}`, code: `d${id}`, bookingUrl: `${E2E.stubURL}/booking/${id}`, ...over })
    .returning();
  return c;
}

/**
 * Creates a published seminar whose start is `startsInMin` minutes from now (negative = already started).
 * This is how the tests move the clock on the server side: instead of faking server time, the seminar is
 * placed in time so that "now" falls into the phase under test (before / live / booking / ended).
 */
export async function createSeminar(
  over: Partial<typeof seminars.$inferInsert> & { startsInMin?: number; consultantIds?: string[] } = {},
) {
  const t = await tenant();
  const id = uid();
  const { startsInMin = 7 * 24 * 60, consultantIds, ...rest } = over;
  const [s] = await db
    .insert(seminars)
    .values({
      tenantId: t.id,
      slug: `seminer-${id}`,
      title: `Almanya'da Ev Almak ${id}`,
      description: "Almanya'da gayrimenkul semineri",
      startsAt: new Date(Date.now() + startsInMin * MIN),
      durationMinutes: 90,
      meetingUrl: `${E2E.stubURL}/meet/${id}`,
      meetingOpensBeforeMin: 15,
      bookingSwitchAfterMin: 45,
      status: "published",
      ...rest,
    })
    .returning();
  if (consultantIds?.length) {
    await db.insert(seminarConsultants).values(consultantIds.map((consultantId) => ({ seminarId: s.id, consultantId }))).onConflictDoNothing();
  }
  return s;
}

export async function setSeminarStart(seminarId: string, startsInMin: number) {
  await db.update(seminars).set({ startsAt: new Date(Date.now() + startsInMin * MIN) }).where(eq(seminars.id, seminarId));
}

export async function registrationByEmail(seminarId: string, email: string) {
  const [r] = await db
    .select()
    .from(registrations)
    .where(and(eq(registrations.seminarId, seminarId), eq(registrations.emailNormalized, email.toLowerCase())))
    .limit(1);
  return r ?? null;
}

export async function registrationsOf(seminarId: string) {
  return db.select().from(registrations).where(eq(registrations.seminarId, seminarId));
}

/** Registers directly in the DB (fast path for tests that are not about the form itself). */
export async function insertRegistration(
  seminarId: string,
  over: Partial<typeof registrations.$inferInsert> & { createdMinAgo?: number } = {},
) {
  const t = await tenant();
  const id = uid();
  const email = (over.email ?? `kisi-${id}@e2e.test`).toLowerCase();
  const { createdMinAgo, ...rest } = over;
  const [r] = await db
    .insert(registrations)
    .values({
      tenantId: t.id,
      seminarId,
      source: "admin",
      firstName: "Test",
      lastName: id,
      email,
      emailNormalized: email,
      token: `t${id}`.slice(0, 20),
      inviteCode: `i${id}`.slice(0, 20),
      consentPrivacyAt: new Date(),
      consentVersion: "e2e",
      ...(createdMinAgo != null ? { createdAt: new Date(Date.now() - createdMinAgo * MIN) } : {}),
      ...rest,
    })
    .returning();
  return r;
}

export async function clicksOf(registrationId: string) {
  return db.select().from(linkClicks).where(eq(linkClicks.registrationId, registrationId));
}

export async function emailRowsOf(registrationId: string) {
  return db.select().from(emailMessages).where(eq(emailMessages.registrationId, registrationId));
}

export async function count(table: "registrations", seminarId: string) {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(registrations).where(eq(registrations.seminarId, seminarId));
  void table;
  return Number(r.n);
}

// ---------- fake Brevo inbox ----------

export type CapturedEmail = {
  messageId: string;
  sender: { name: string; email: string };
  to: { email: string; name: string }[];
  subject: string;
  htmlContent: string;
  textContent: string;
  attachment?: { name: string; content: string }[];
  tags: string[];
};

export async function inbox(to: string): Promise<CapturedEmail[]> {
  const res = await fetch(`${E2E.brevoURL}/_emails?to=${encodeURIComponent(to)}`);
  return (await res.json()) as CapturedEmail[];
}

/** Waits until `to` has at least `n` emails (optionally of one kind, i.e. Brevo tag). */
export async function waitForEmails(to: string, n = 1, kind?: string): Promise<CapturedEmail[]> {
  let list: CapturedEmail[] = [];
  await expect
    .poll(
      async () => {
        list = (await inbox(to)).filter((e) => !kind || e.tags.includes(kind));
        return list.length;
      },
      { timeout: 15_000, message: `waiting for ${n} email(s)${kind ? ` of kind ${kind}` : ""} to ${to}` },
    )
    .toBeGreaterThanOrEqual(n);
  return list;
}

export async function failNextEmails(count = 1) {
  await fetch(`${E2E.brevoURL}/_fail`, { method: "POST", body: JSON.stringify({ count }) });
}

export const icsOf = (e: CapturedEmail) => {
  const a = e.attachment?.find((x) => x.name.endsWith(".ics"));
  return a ? Buffer.from(a.content, "base64").toString("utf8") : null;
};

/** Unfolds ICS content lines (RFC 5545 line folding). */
export const unfoldIcs = (ics: string) => ics.replace(/\r?\n[ \t]/g, "");

// ---------- app helpers ----------

export async function runCron(request: APIRequestContext) {
  const res = await request.get("/api/cron/reminders", { headers: { authorization: `Bearer ${E2E.cronSecret}` } });
  expect(res.status()).toBe(200);
  return (await res.json()) as Record<string, unknown>;
}

export async function adminLogin(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("E-posta").fill(E2E.admin.email);
  await page.getByLabel("Şifre").fill(E2E.admin.password);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

export async function fillRegistration(
  page: Page,
  v: { firstName?: string; lastName?: string; email: string; phone?: string; consent?: boolean; whatsapp?: boolean; marketing?: boolean },
) {
  await page.locator("#firstName").fill(v.firstName ?? "Ayşe");
  await page.locator("#lastName").fill(v.lastName ?? "Yılmaz");
  await page.locator("#email").fill(v.email);
  if (v.phone != null && (await page.locator("#phone").count())) await page.locator("#phone").fill(v.phone);
  if (v.consent !== false) await page.locator('input[name="consent"]').check();
  if (v.whatsapp || v.marketing) await page.locator('input[name="updates"]').check(); // one combined opt-in
}

export async function submitRegistration(page: Page) {
  await page.getByRole("button", { name: /^(Kaydımı tamamla|Seminere katıl|Anmeldung abschließen|Am Seminar teilnehmen)$/ }).click();
}

export const BRAND_FORBIDDEN = /DMN\s*Finanz/i;
