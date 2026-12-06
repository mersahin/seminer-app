import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type DB } from "@/db";
import { consultants, seminars, tenants } from "@/db/schema";
import { deleteConsultant, restoreConsultant } from "@/lib/consultants";
import { createRegistration, syncSeminarConsultants } from "@/lib/registration";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("createRegistration (Postgres)", () => {
  let db: DB;
  let tenantId: string;
  let seminarId: string;
  let ids: string[];

  beforeAll(async () => {
    db = createDb(url!);
    await db.execute(sql`drop schema if exists public cascade; create schema public; drop schema if exists drizzle cascade;`);
    await migrate(db, { migrationsFolder: "drizzle" });
    [{ id: tenantId }] = await db.insert(tenants).values({ slug: "t", name: "T" }).returning();
    [{ id: seminarId }] = await db
      .insert(seminars)
      .values({ tenantId, slug: "s", title: "S", startsAt: new Date(Date.now() + 86400000), status: "published" })
      .returning();
    const cs = await db
      .insert(consultants)
      .values([
        { tenantId, name: "A", code: "a" },
        { tenantId, name: "B", code: "b" },
        { tenantId, name: "C", code: "c" },
      ])
      .returning();
    ids = cs.map((c) => c.id);
    await syncSeminarConsultants(db, tenantId, seminarId);
  });

  afterAll(async () => {
    await (db as unknown as { $client: { end(): Promise<void> } }).$client.end();
  });

  const input = (email: string) => ({ firstName: "X", lastName: "Y", email });

  it("rejects duplicates case-insensitively", async () => {
    const a = await createRegistration(db, { tenantId, seminarId, consultantId: ids[0], input: input("dup@x.de") });
    const b = await createRegistration(db, { tenantId, seminarId, input: input(" DUP@x.de ") });
    expect(a.status).toBe("created");
    expect(b.status).toBe("duplicate");
    expect(b.registration.id).toBe(a.registration.id);
  });

  it("distributes concurrent pool registrations fairly", async () => {
    const results = await Promise.all(
      Array.from({ length: 29 }, (_, i) => createRegistration(db, { tenantId, seminarId, input: input(`p${i}@x.de`) })),
    );
    expect(results.every((r) => r.status === "created")).toBe(true);
    const rows = await db.execute<{ consultant_id: string; n: number }>(
      sql`select consultant_id, count(*)::int n from registrations where seminar_id = ${seminarId} group by consultant_id`,
    );
    // 1 own-link + 29 pool = 30 → 10 each
    expect(rows.map((r) => Number(r.n)).sort()).toEqual([10, 10, 10]);
  });

  it("handles a concurrent double submit", async () => {
    const [a, b] = await Promise.all([
      createRegistration(db, { tenantId, seminarId, input: input("race@x.de") }),
      createRegistration(db, { tenantId, seminarId, input: input("race@x.de") }),
    ]);
    expect([a.status, b.status].sort()).toEqual(["created", "duplicate"]);
  });

  it("removes a consultant without data for good", async () => {
    const [x] = await db.insert(consultants).values({ tenantId, name: "X", code: "x" }).returning();
    await syncSeminarConsultants(db, tenantId, seminarId);
    expect(await deleteConsultant(db, tenantId, x.id)).toBe("removed");
    const left = await db.execute(sql`select 1 from consultants where id = ${x.id}`);
    expect(left.length).toBe(0);
  });

  it("archives a consultant with registrations, keeps or redistributes them", async () => {
    const before = await db.execute<{ n: number }>(sql`select count(*)::int n from registrations where consultant_id = ${ids[2]}`);
    expect(Number(before[0].n)).toBeGreaterThan(0);
    // Wrong tenant does nothing.
    expect(await deleteConsultant(db, "00000000-0000-0000-0000-000000000000", ids[2])).toBe("not_found");
    expect(await deleteConsultant(db, tenantId, ids[2], { redistribute: true })).toBe("archived");
    const [c] = await db.execute<{ deleted_at: Date | null; active: boolean }>(sql`select deleted_at, active from consultants where id = ${ids[2]}`);
    expect(c.deleted_at).not.toBeNull();
    expect(c.active).toBe(false);
    const after = await db.execute<{ n: number }>(sql`select count(*)::int n from registrations where consultant_id = ${ids[2]}`);
    expect(Number(after[0].n)).toBe(0);
    // New pool registrations skip the deleted consultant.
    const r = await createRegistration(db, { tenantId, seminarId, input: input("after-delete@x.de") });
    expect(r.status === "created" && r.registration.consultantId).not.toBe(ids[2]);
    expect(await restoreConsultant(db, tenantId, ids[2])).toBe(true);
    const [back] = await db.execute<{ deleted_at: Date | null }>(sql`select deleted_at from consultants where id = ${ids[2]}`);
    expect(back.deleted_at).toBeNull();
  });

  it("archives without redistributing when asked", async () => {
    const before = await db.execute<{ n: number }>(sql`select count(*)::int n from registrations where consultant_id = ${ids[1]}`);
    expect(await deleteConsultant(db, tenantId, ids[1])).toBe("archived");
    const after = await db.execute<{ n: number }>(sql`select count(*)::int n from registrations where consultant_id = ${ids[1]}`);
    expect(after[0].n).toBe(before[0].n);
  });

  it("manual distribution leaves pool registrations unassigned; consultant links still attribute", async () => {
    const [{ id: manualId }] = await db
      .insert(seminars)
      .values({ tenantId, slug: "manual", title: "M", startsAt: new Date(Date.now() + 86400000), status: "published", distributionMode: "manual" })
      .returning();
    await syncSeminarConsultants(db, tenantId, manualId);
    const pool = await createRegistration(db, { tenantId, seminarId: manualId, input: { ...input("pool@x.de"), phone: "0176 1", whatsappConsent: true } });
    expect(pool.registration.consultantId).toBeNull();
    expect(pool.registration.source).toBe("pool");
    expect(pool.registration.whatsappConsent).toBe(true);
    const own = await createRegistration(db, { tenantId, seminarId: manualId, consultantId: ids[0], input: input("own@x.de") });
    expect(own.registration.consultantId).toBe(ids[0]);
    // WhatsApp consent without a phone number is not stored.
    const noPhone = await createRegistration(db, { tenantId, seminarId: manualId, input: { ...input("nophone@x.de"), whatsappConsent: true } });
    expect(noPhone.registration.whatsappConsent).toBe(false);
  });
});
