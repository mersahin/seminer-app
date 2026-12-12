import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type DB } from "@/db";
import { auditLog, linkClicks, registrations, seminars, tenants } from "@/db/schema";
import { deleteSeminar, restoreSeminar } from "@/lib/seminar-delete";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("deleteSeminar / restoreSeminar (Postgres)", () => {
  let db: DB;
  let tenantId: string;
  let otherTenant: string;

  beforeAll(async () => {
    db = createDb(url!);
    await db.execute(sql`drop schema if exists public cascade; create schema public; drop schema if exists drizzle cascade;`);
    await migrate(db, { migrationsFolder: "drizzle" });
    [{ id: tenantId }] = await db.insert(tenants).values({ slug: "t", name: "T" }).returning();
    [{ id: otherTenant }] = await db.insert(tenants).values({ slug: "o", name: "O" }).returning();
  });

  afterAll(async () => {
    await (db as unknown as { $client: { end(): Promise<void> } }).$client.end();
  });

  const mk = async (slug: string, status: "draft" | "published" = "draft", tenant = tenantId) =>
    (await db.insert(seminars).values({ tenantId: tenant, slug, title: slug, startsAt: new Date(Date.now() + 86400000), status }).returning())[0].id;
  const reg = (seminarId: string, email: string) =>
    db.insert(registrations).values({
      tenantId,
      seminarId,
      source: "pool",
      firstName: "A",
      lastName: "B",
      email,
      emailNormalized: email,
      token: `tok${Math.random().toString(36).slice(2, 12)}`,
      consentPrivacyAt: new Date(),
      consentVersion: "v",
    });

  it("removes a seminar without data for good", async () => {
    const id = await mk("empty");
    const r = await deleteSeminar(db, tenantId, id);
    expect(r.result).toBe("removed");
    expect(await db.select().from(seminars).where(eq(seminars.id, id))).toHaveLength(0);
  });

  it("a click alone counts as data", async () => {
    const id = await mk("clicked", "published");
    await db.insert(linkClicks).values({ tenantId, seminarId: id, linkType: "default", phase: "before", action: "form" });
    expect((await deleteSeminar(db, tenantId, id)).result).toBe("trashed");
  });

  it("moves a seminar with registrations to the trash, keeps data, and restores the previous status", async () => {
    const id = await mk("withdata", "published");
    await reg(id, "x@y.de");
    const r = await deleteSeminar(db, tenantId, id);
    expect(r).toMatchObject({ result: "trashed", prevStatus: "published", regs: 1 });
    const [s] = await db.select().from(seminars).where(eq(seminars.id, id));
    expect(s.status).toBe("deleted");
    expect(s.listed).toBe(false);
    expect(await db.select().from(registrations).where(eq(registrations.seminarId, id))).toHaveLength(1);

    // the action writes this audit row; restore reads prevStatus from it
    await db.insert(auditLog).values({ tenantId, actorType: "admin", action: "seminar.delete", entityType: "seminar", entityId: id, details: { prevStatus: "published" } });
    expect(await restoreSeminar(db, tenantId, id)).toBe("published");
    expect((await db.select().from(seminars).where(eq(seminars.id, id)))[0].status).toBe("published");
    expect(await restoreSeminar(db, tenantId, id)).toBeNull(); // not in trash any more
  });

  it("restores as draft when the previous status is unknown", async () => {
    const id = await mk("unknown", "published");
    await reg(id, "u@y.de");
    await deleteSeminar(db, tenantId, id);
    expect(await restoreSeminar(db, tenantId, id)).toBe("draft");
  });

  it("permanent delete removes the seminar with its registrations and clicks", async () => {
    const id = await mk("purge", "published");
    await reg(id, "p@y.de");
    await db.insert(linkClicks).values({ tenantId, seminarId: id, linkType: "default", phase: "before", action: "form" });
    expect((await deleteSeminar(db, tenantId, id, { permanent: true })).result).toBe("removed");
    expect(await db.select().from(registrations).where(eq(registrations.seminarId, id))).toHaveLength(0);
    expect(await db.select().from(linkClicks).where(eq(linkClicks.seminarId, id))).toHaveLength(0);
  });

  it("never touches another tenant's seminar or bad ids", async () => {
    const id = await mk("foreign", "draft", otherTenant);
    expect((await deleteSeminar(db, tenantId, id)).result).toBe("not_found");
    expect((await deleteSeminar(db, tenantId, "not-a-uuid")).result).toBe("not_found");
    expect(await db.select().from(seminars).where(eq(seminars.id, id))).toHaveLength(1);
  });
});
