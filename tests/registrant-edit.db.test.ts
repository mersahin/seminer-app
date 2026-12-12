import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type DB } from "@/db";
import { registrations, seminars, tenants } from "@/db/schema";
import { createRegistration } from "@/lib/registration";
import { updateRegistrant } from "@/lib/registrant-edit";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("updateRegistrant (Postgres)", () => {
  let db: DB;
  let tenantId: string;
  let otherTenant: string;
  let seminarId: string;

  beforeAll(async () => {
    db = createDb(url!);
    await db.execute(sql`drop schema if exists public cascade; create schema public; drop schema if exists drizzle cascade;`);
    await migrate(db, { migrationsFolder: "drizzle" });
    [{ id: tenantId }, { id: otherTenant }] = await db.insert(tenants).values([{ slug: "t", name: "T" }, { slug: "o", name: "O" }]).returning();
    [{ id: seminarId }] = await db
      .insert(seminars)
      .values({ tenantId, slug: "s", title: "S", startsAt: new Date(Date.now() + 86400000), status: "published" })
      .returning();
  });

  afterAll(async () => {
    await (db as unknown as { $client: { end(): Promise<void> } }).$client.end();
  });

  const reg = async (email: string, phone?: string, whatsappConsent = false) =>
    (await createRegistration(db, { tenantId, seminarId, input: { firstName: "Ali", lastName: "Veli", email, phone, whatsappConsent } })).registration;
  const get = async (id: string) => (await db.select().from(registrations).where(eq(registrations.id, id)))[0];

  it("normalises phone at registration but never rejects it", async () => {
    expect((await reg("n1@x.de", "0176 123 45 67")).phone).toBe("+491761234567");
    expect((await reg("n2@x.de", "bitte anrufen")).phone).toBe("bitte anrufen");
  });

  it("updates and normalises the phone, keeps WhatsApp consent, logs masked values", async () => {
    const r = await reg("a@x.de", "0176 000", true);
    const res = await updateRegistrant(db, tenantId, r.id, { phone: "+90 532 123 45 67" });
    expect(res.ok).toBe(true);
    const row = await get(r.id);
    expect(row.phone).toBe("+905321234567");
    expect(row.whatsappConsent).toBe(true);
    if (res.ok) {
      expect(res.changed).toEqual(["phone"]);
      expect(JSON.stringify(res.details)).not.toContain("5321234567");
    }
  });

  it("rejects an invalid phone and changes nothing", async () => {
    const r = await reg("b@x.de", "0176 1234567");
    const res = await updateRegistrant(db, tenantId, r.id, { phone: "+90 532", firstName: "Yeni" });
    expect(res).toEqual({ ok: false, error: expect.stringContaining("Türkiye") });
    expect((await get(r.id)).firstName).toBe("Ali");
  });

  it("clearing the phone drops WhatsApp consent", async () => {
    const r = await reg("c@x.de", "0176 1234567", true);
    await updateRegistrant(db, tenantId, r.id, { phone: "", whatsappConsent: true });
    const row = await get(r.id);
    expect(row.phone).toBeNull();
    expect(row.whatsappConsent).toBe(false);
  });

  it("keeps the duplicate-email rule", async () => {
    await reg("taken@x.de");
    const r = await reg("d@x.de");
    const res = await updateRegistrant(db, tenantId, r.id, { email: " TAKEN@x.de " });
    expect(res.ok).toBe(false);
    expect((await get(r.id)).email).toBe("d@x.de");
    // Same address with different case is fine (own row).
    const ok = await updateRegistrant(db, tenantId, r.id, { email: "D@x.de", lastName: "  Yılmaz  " });
    expect(ok.ok).toBe(true);
    const row = await get(r.id);
    expect(row.email).toBe("D@x.de");
    expect(row.emailNormalized).toBe("d@x.de");
    expect(row.lastName).toBe("Yılmaz");
  });

  it("validates names and email", async () => {
    const r = await reg("e@x.de");
    expect((await updateRegistrant(db, tenantId, r.id, { firstName: " " })).ok).toBe(false);
    expect((await updateRegistrant(db, tenantId, r.id, { email: "kaputt" })).ok).toBe(false);
  });

  it("is tenant-scoped", async () => {
    const r = await reg("f@x.de", "0176 1234567");
    const res = await updateRegistrant(db, otherTenant, r.id, { phone: "" });
    expect(res.ok).toBe(false);
    expect((await get(r.id)).phone).toBe("+491761234567");
  });

  it("reports no change when nothing differs", async () => {
    const r = await reg("g@x.de", "0176 1234567");
    const res = await updateRegistrant(db, tenantId, r.id, { phone: "0176 123 45 67", firstName: "Ali" });
    expect(res.ok && res.changed).toEqual([]);
  });
});
