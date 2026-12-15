import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type DB } from "@/db";
import { adminUsers, tenants } from "@/db/schema";
import { codeForStep, generateSecret, hashRecoveryCode, stepAt } from "@/lib/totp";
import { checkSecondFactor, LOCK_MINUTES, MAX_FAILED } from "@/lib/two-factor";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("checkSecondFactor (Postgres)", () => {
  let db: DB;
  let tenantId: string;

  beforeAll(async () => {
    db = createDb(url!);
    await db.execute(sql`drop schema if exists public cascade; create schema public; drop schema if exists drizzle cascade;`);
    await migrate(db, { migrationsFolder: "drizzle" });
    [{ id: tenantId }] = await db.insert(tenants).values({ slug: "t", name: "T" }).returning();
  });

  afterAll(async () => {
    await (db as unknown as { $client: { end(): Promise<void> } }).$client.end();
  });

  const mkUser = async (secret: string, recovery: string[] = []) =>
    (
      await db
        .insert(adminUsers)
        .values({
          tenantId,
          email: `u${Math.random().toString(36).slice(2)}@x.de`,
          passwordHash: "x",
          totpSecret: secret,
          totpEnabledAt: new Date(),
          totpRecoveryHashes: await Promise.all(recovery.map(hashRecoveryCode)),
        })
        .returning()
    )[0];
  const reload = async (id: string) => (await db.select().from(adminUsers).where(eq(adminUsers.id, id)))[0];

  it("accepts a code once, then refuses the same code", async () => {
    const secret = generateSecret();
    const u = await mkUser(secret);
    const now = new Date();
    const code = await codeForStep(secret, stepAt(now.getTime()));
    expect(await checkSecondFactor(db, u, code, now)).toMatchObject({ ok: true, method: "totp" });
    expect(await checkSecondFactor(db, await reload(u.id), code, now)).toMatchObject({ ok: false, reason: "wrong" });
  });

  it("recovery codes work once each", async () => {
    const u = await mkUser(generateSecret(), ["aaaa-bbbb-cccc", "dddd-eeee-ffff"]);
    expect(await checkSecondFactor(db, u, "AAAA BBBB CCCC")).toEqual({ ok: true, method: "recovery", recoveryLeft: 1 });
    expect(await checkSecondFactor(db, await reload(u.id), "aaaa-bbbb-cccc")).toMatchObject({ ok: false, reason: "wrong" });
  });

  it("locks after 5 wrong codes, even for the right code, and unlocks after 15 minutes", async () => {
    const secret = generateSecret();
    const u = await mkUser(secret);
    const now = new Date();
    for (let i = 1; i < MAX_FAILED; i++) expect(await checkSecondFactor(db, await reload(u.id), "000000", now)).toMatchObject({ reason: "wrong" });
    expect(await checkSecondFactor(db, await reload(u.id), "000000", now)).toMatchObject({ reason: "locked" });
    const right = await codeForStep(secret, stepAt(now.getTime()));
    expect(await checkSecondFactor(db, await reload(u.id), right, now)).toMatchObject({ reason: "locked" });
    const later = new Date(now.getTime() + (LOCK_MINUTES + 1) * 60_000);
    const code = await codeForStep(secret, stepAt(later.getTime()));
    expect(await checkSecondFactor(db, await reload(u.id), code, later)).toMatchObject({ ok: true });
  });
});
