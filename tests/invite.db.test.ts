import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb, type DB } from "@/db";
import { consultants, registrations, seminars, tenants } from "@/db/schema";
import { ensureInviteCode, loadInvite } from "@/lib/invite";
import { createRegistration, syncSeminarConsultants } from "@/lib/registration";

vi.mock("@/lib/env", () => ({ getEnv: () => ({ APP_URL: "https://x.test" }) }));

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("invite chain (Postgres)", () => {
  let db: DB;
  let tenantId: string;
  let seminarId: string;
  let ali: string;
  let veli: string;

  beforeAll(async () => {
    db = createDb(url!);
    await db.execute(sql`drop schema if exists public cascade; create schema public; drop schema if exists drizzle cascade;`);
    await migrate(db, { migrationsFolder: "drizzle" });
    [{ id: tenantId }] = await db.insert(tenants).values({ slug: "t", name: "T" }).returning();
    [{ id: seminarId }] = await db
      .insert(seminars)
      .values({ tenantId, slug: "s", title: "S", startsAt: new Date(Date.now() + 86400000), status: "published" })
      .returning();
    const cs = await db.insert(consultants).values([{ tenantId, name: "Ali", code: "ali" }, { tenantId, name: "Veli", code: "veli" }]).returning();
    [ali, veli] = cs.map((c) => c.id);
    await syncSeminarConsultants(db, tenantId, seminarId);
  });

  afterAll(async () => {
    await (db as unknown as { $client: { end(): Promise<void> } }).$client.end();
  });

  const input = (email: string) => ({ firstName: email.split("@")[0], lastName: "Y", email });

  /** What the register action does with an invite code. */
  async function registerVia(code: string, email: string) {
    const inv = await loadInvite(db, code);
    expect(inv).not.toBeNull();
    const res = await createRegistration(db, {
      tenantId,
      seminarId,
      consultantId: inv!.consultant?.id ?? null,
      invitedByRegistrationId: inv!.inviter.id,
      input: input(email),
    });
    expect(res.status).toBe("created");
    return res.registration;
  }

  it("gives every registration its own invite code, separate from the personal token", async () => {
    const { registration: m } = await createRegistration(db, { tenantId, seminarId, consultantId: ali, input: input("mehmet@x.de") });
    expect(m.inviteCode).toMatch(/^[a-z0-9]{6}$/);
    expect(m.inviteCode).not.toBe(m.token);
    expect(m.invitedByRegistrationId).toBeNull();
  });

  it("keeps the original consultant along a multi-level chain and records each inviter", async () => {
    const { registration: mehmet } = await createRegistration(db, { tenantId, seminarId, consultantId: ali, input: input("mehmet2@x.de") });
    const hasan = await registerVia(mehmet.inviteCode!, "hasan@x.de");
    expect(hasan.consultantId).toBe(ali);
    expect(hasan.source).toBe("consultant_link");
    expect(hasan.invitedByRegistrationId).toBe(mehmet.id);
    const ayse = await registerVia(hasan.inviteCode!, "ayse@x.de");
    expect(ayse.consultantId).toBe(ali);
    expect(ayse.invitedByRegistrationId).toBe(hasan.id);
  });

  it("sends invitees of a pool registrant through the pool", async () => {
    const { registration: p } = await createRegistration(db, { tenantId, seminarId, input: input("pool@x.de") });
    expect(p.source).toBe("pool");
    const inv = await loadInvite(db, p.inviteCode!);
    expect(inv!.consultant).toBeNull();
    const f = await registerVia(p.inviteCode!, "poolfriend@x.de");
    expect(f.source).toBe("pool");
    expect(f.invitedByRegistrationId).toBe(p.id);
    expect([ali, veli]).toContain(f.consultantId);
  });

  it("falls back to the pool when the inviter's consultant was deleted or deactivated", async () => {
    const [x] = await db.insert(consultants).values({ tenantId, name: "X", code: "x" }).returning();
    const { registration: r } = await createRegistration(db, { tenantId, seminarId, consultantId: x.id, input: input("xreg@x.de") });
    await db.update(consultants).set({ active: false }).where(eq(consultants.id, x.id));
    expect((await loadInvite(db, r.inviteCode!))!.consultant).toBeNull();
  });

  it("creates a code on first use for rows without one, and ignores unknown codes", async () => {
    const { registration: r } = await createRegistration(db, { tenantId, seminarId, consultantId: ali, input: input("old@x.de") });
    await db.update(registrations).set({ inviteCode: null }).where(eq(registrations.id, r.id));
    const code = await ensureInviteCode(db, { id: r.id, inviteCode: null });
    expect(code).toMatch(/^[a-z0-9]{6}$/);
    expect(await ensureInviteCode(db, { id: r.id, inviteCode: null })).toBe(code);
    expect(await loadInvite(db, "nope99")).toBeNull();
    expect(await loadInvite(db, "../x")).toBeNull();
  });
});
