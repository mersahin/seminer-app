import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type DB } from "@/db";
import { auditLog, emailMessages, opsState, registrations, seminars, tenants } from "@/db/schema";
import { alertsFor, runChecks } from "@/lib/ops";
import { audit } from "@/lib/audit";
import { SMTP2GO_LIMITS_KEY, saveSmtp2goLimits, savedSmtp2goLimits, smtp2goUsage } from "@/lib/smtp2go-quota";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("ops checks + alerts (Postgres)", () => {
  let db: DB;
  let tenantId: string;
  let seminarId: string;

  beforeAll(async () => {
    db = createDb(url!);
    await db.execute(sql`drop schema if exists public cascade; create schema public; drop schema if exists drizzle cascade;`);
    await migrate(db, { migrationsFolder: "drizzle" });
    [{ id: tenantId }] = await db.insert(tenants).values({ slug: "t", name: "T" }).returning();
    [{ id: seminarId }] = await db
      .insert(seminars)
      .values({ tenantId, slug: "s", title: "Pilot", startsAt: new Date(Date.now() + 3 * 3600_000), status: "published", meetingUrl: "" })
      .returning();
  });
  afterAll(async () => {
    await (db as unknown as { $client: { end(): Promise<void> } }).$client.end();
  });

  it("flags a seminar starting soon without a meeting link, then alerts once and reports recovery", async () => {
    const { checks } = await runChecks(db, { tenantId });
    const c = checks.find((x) => x.id === `seminar.no_meeting:${seminarId}`)!;
    expect(c.ok).toBe(false);

    const first = await alertsFor(db, checks);
    expect(first.map((a) => a.subject).join()).toContain("toplantı linki yok");
    // second run within 6h: de-duplicated
    expect((await alertsFor(db, checks)).filter((a) => a.subject.includes("toplantı"))).toHaveLength(0);
    // after 7h it repeats
    expect((await alertsFor(db, checks, new Date(Date.now() + 7 * 3600_000))).filter((a) => a.subject.includes("toplantı"))).toHaveLength(1);

    await db.update(seminars).set({ meetingUrl: "https://meet.example/x" }).where(sql`id = ${seminarId}`);
    const after = await runChecks(db, { tenantId });
    const recovered = await alertsFor(db, after.checks);
    expect(recovered.map((a) => a.subject).join()).toContain("Düzeldi");
    expect(await db.select().from(opsState).where(sql`key like 'alert:seminar.no_meeting%'`)).toHaveLength(0);
  });

  it("counts recent errors, failed emails and failed logins", async () => {
    await db.insert(auditLog).values(Array.from({ length: 4 }, () => ({ actorType: "system" as const, action: "system.error", level: "error" as const, details: { message: "boom" } })));
    await db.insert(auditLog).values(Array.from({ length: 12 }, () => ({ actorType: "public" as const, action: "auth.login_failed", level: "warn" as const })));
    const [r] = await db
      .insert(registrations)
      .values({ tenantId, seminarId, source: "pool", firstName: "A", lastName: "B", email: "a@b.de", emailNormalized: "a@b.de", token: "tok1", consentPrivacyAt: new Date(), consentVersion: "1" })
      .returning();
    await db.insert(emailMessages).values({ tenantId, registrationId: r.id, kind: "confirmation", status: "failed" });
    const { checks, metrics } = await runChecks(db, { tenantId });
    const by = Object.fromEntries(checks.map((c) => [c.id, c]));
    expect(by["app.errors"].ok).toBe(false);
    expect(by["app.errors"].detail).toContain("4× boom");
    expect(by["auth.bruteforce"].ok).toBe(false);
    expect(by["email.failed"].ok).toBe(false);
    expect(metrics.errors15m).toBe(4);
  });

  it("audit() stores masked details and never throws", async () => {
    process.env.DATABASE_URL = url;
    await audit({ actor: { type: "admin", id: "00000000-0000-0000-0000-000000000001", email: "boss@firma.de", tenantId }, action: "export.csv", level: "warn", details: { note: "sent to ali.veli@web.de", rows: 3 } });
    const [row] = await db.select().from(auditLog).where(sql`action = 'export.csv'`);
    expect(row.actorLabel).toBe("boss@firma.de");
    expect(row.details).toEqual({ note: "sent to a***i@w***.de", rows: 3 });
    // invalid uuid makes the insert fail: audit must swallow it
    await expect(audit({ actor: { type: "admin", id: "not-a-uuid", email: "x@y.de", tenantId }, action: "x" })).resolves.toBeUndefined();
  });

  it("smtp2go usage query runs (regression: bare 'day'/'month' labels were a syntax error)", async () => {
    const u = await smtp2goUsage(db, new Date(), {} as never);
    expect(u).toMatchObject({ day: expect.any(Number), month: expect.any(Number) });
  });

  it("admin-saved SMTP2GO limits override env/defaults", async () => {
    await saveSmtp2goLimits(db, { monthlyLimit: 12345, dailyLimit: 0 });
    try {
      const u = await smtp2goUsage(db, new Date(), { SMTP2GO_MONTHLY_LIMIT: "1000", SMTP2GO_DAILY_LIMIT: "200" } as never);
      expect(u).toMatchObject({ monthlyLimit: 12345, dailyLimit: 0 });
      expect(await savedSmtp2goLimits(db)).toEqual({ monthlyLimit: 12345, dailyLimit: 0 });
    } finally {
      await db.delete(opsState).where(eq(opsState.key, SMTP2GO_LIMITS_KEY));
    }
  });

  it("runChecks survives with MAIL_PROVIDER=smtp2go", async () => {
    const prev = process.env.MAIL_PROVIDER;
    process.env.MAIL_PROVIDER = "smtp2go";
    try {
      const { checks } = await runChecks(db, { tenantId });
      expect(checks.find((c) => c.id === "email.smtp2go_quota")).toBeTruthy();
      expect(checks.find((c) => c.id === "check.smtp2go_quota")).toBeUndefined();
    } finally {
      if (prev === undefined) delete process.env.MAIL_PROVIDER;
      else process.env.MAIL_PROVIDER = prev;
    }
  });
});

