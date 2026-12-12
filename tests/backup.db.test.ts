import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type DB } from "@/db";
import { auditLog, consultants, registrations, seminars, tenants } from "@/db/schema";
import { createSnapshot, decodeSnapshot, encodeSnapshot, listTables, restoreSnapshot } from "@/lib/backup";
import { backupKey, expiredKeys, runBackup, type R2Bucket } from "@/lib/backup-store";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

/** In-memory stand-in for the R2 binding. */
function memoryBucket(): R2Bucket & { store: Map<string, { body: Uint8Array; meta: Record<string, string>; uploaded: Date }> } {
  const store = new Map<string, { body: Uint8Array; meta: Record<string, string>; uploaded: Date }>();
  return {
    store,
    async put(key, value, opts) {
      store.set(key, { body: new Uint8Array(value), meta: opts?.customMetadata ?? {}, uploaded: new Date() });
      return { key, size: value.length, uploaded: new Date() };
    },
    async get(key) {
      const o = store.get(key);
      if (!o) return null;
      return { key, size: o.body.length, uploaded: o.uploaded, customMetadata: o.meta, arrayBuffer: async () => o.body.slice().buffer };
    },
    async list() {
      return { objects: [...store.entries()].map(([key, o]) => ({ key, size: o.body.length, uploaded: o.uploaded, customMetadata: o.meta })), truncated: false };
    },
    async delete(keys) {
      for (const k of Array.isArray(keys) ? keys : [keys]) store.delete(k);
    },
  };
}

d("backups (Postgres)", () => {
  let db: DB;
  let target: DB;
  let tenantId: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    db = createDb(url!);
    await db.execute(sql`drop schema if exists public cascade; create schema public; drop schema if exists drizzle cascade;`);
    await migrate(db, { migrationsFolder: "drizzle" });
    [{ id: tenantId }] = await db.insert(tenants).values({ slug: "t", name: "Firma \"Ö\" ğüş", legal: { companyName: "X GmbH" } }).returning();
    const [c] = await db.insert(consultants).values({ tenantId, name: "Ayşe", code: "ayse", weight: 2 }).returning();
    const [s] = await db
      .insert(seminars)
      .values({ tenantId, slug: "s", title: "Emlak", startsAt: new Date("2026-12-21T19:00:00Z"), status: "published", formFields: [{ key: "q", label: "Soru?", type: "text", required: false }] })
      .returning();
    await db.insert(registrations).values({
      tenantId, seminarId: s.id, consultantId: c.id, source: "consultant_link", firstName: "Ali", lastName: "Veli", email: "ali@example.de",
      emailNormalized: "ali@example.de", token: "abc123", consentPrivacyAt: new Date("2026-12-10T10:11:12.345Z"), consentVersion: "1", answers: { q: "evet", ok: true },
    });
    await db.insert(auditLog).values([{ actorType: "system", action: "x" }, { actorType: "system", action: "y" }]);

    // separate empty database as restore target
    const admin = createDb(url!.replace(/\/[^/]+$/, "/postgres"));
    await admin.execute(sql`drop database if exists seminer_restore_t`);
    await admin.execute(sql`create database seminer_restore_t`);
    await (admin as unknown as { $client: { end(): Promise<void> } }).$client.end();
    target = createDb(url!.replace(/\/[^/]+$/, "/seminer_restore_t"));
    await migrate(target, { migrationsFolder: "drizzle" });
  });
  afterAll(async () => {
    await (db as unknown as { $client: { end(): Promise<void> } }).$client.end();
    await (target as unknown as { $client: { end(): Promise<void> } }).$client.end();
  });

  it("orders tables parents first", async () => {
    const t = await listTables(db);
    expect(t.indexOf("tenants")).toBeLessThan(t.indexOf("seminars"));
    expect(t.indexOf("seminars")).toBeLessThan(t.indexOf("registrations"));
    expect(t.indexOf("consultants")).toBeLessThan(t.indexOf("registrations"));
  });

  it("round-trips: snapshot -> gzip -> restore into an empty DB gives identical data", async () => {
    const snap = await createSnapshot(db);
    const { body } = await encodeSnapshot(snap);
    expect(body[0]).toBe(0x1f);
    const decoded = await decodeSnapshot(body);
    await restoreSnapshot(target, decoded);
    for (const t of snap.tables) {
      const a = await db.execute(sql.raw(`select to_jsonb(x) r from "${t}" x order by 1`));
      const b = await target.execute(sql.raw(`select to_jsonb(x) r from "${t}" x order by 1`));
      expect(b, t).toEqual(a);
    }
    // sequences continue after restored ids
    const [row] = await target.insert(auditLog).values({ actorType: "system", action: "z" }).returning();
    expect(row.id).toBeGreaterThan(2);
  });

  it("refuses a non-empty target unless wipe", async () => {
    const snap = await createSnapshot(db);
    await expect(restoreSnapshot(target, snap)).rejects.toThrow(/not empty/);
    const r = await restoreSnapshot(target, snap, { wipe: true });
    expect(r.registrations).toBe(1);
  });

  it("runBackup uploads, verifies and records state", async () => {
    const bucket = memoryBucket();
    await db.execute(sql`insert into ops_state (key, value) values ('alert:backup.stale', '{"title":"x"}') on conflict do nothing`);
    const res = await runBackup(db, bucket, { actor: { type: "system" }, reason: "test" });
    const [al] = await db.execute<{ n: number }>(sql`select count(*)::int n from ops_state where key = 'alert:backup.stale'`);
    expect(al.n).toBe(0);
    expect(res.verified).toBe(true);
    expect(bucket.store.has(res.key)).toBe(true);
    expect(res.counts.registrations).toBe(1);
    const [st] = await db.execute<{ n: number }>(sql`select count(*)::int n from ops_state where key = 'backup.last'`);
    expect(st.n).toBe(1);
  });

  it("runBackup fails loudly when the stored copy is corrupted", async () => {
    const bucket = memoryBucket();
    const orig = bucket.put.bind(bucket);
    bucket.put = async (k, v, o) => orig(k, v.slice(0, v.length - 3), o);
    await expect(runBackup(db, bucket, { actor: { type: "system" }, reason: "test" })).rejects.toThrow(/checksum/);
    const [st] = await db.execute<{ n: number }>(sql`select count(*)::int n from audit_log where action = 'backup.failed'`);
    expect(st.n).toBe(1);
  });
});

describe("backup retention", () => {
  it("keeps everything for 30 days and the first of each month for a year", () => {
    const now = new Date("2026-12-12T00:00:00Z");
    const mk = (iso: string) => ({ key: backupKey(new Date(iso)), uploaded: new Date(iso) });
    const objs = [
      mk("2026-12-11T04:30:00Z"), // recent
      mk("2026-11-20T04:30:00Z"), // 22 days
      mk("2026-10-01T00:30:00Z"), // first of October -> keep
      mk("2026-10-05T04:30:00Z"), // not first -> delete
      mk("2025-11-01T00:30:00Z"), // > 1 year -> delete
    ];
    expect(expiredKeys(objs, now).sort()).toEqual([objs[3].key, objs[4].key].sort());
    expect(backupKey(new Date("2026-12-12T06:30:05Z"))).toBe("db/2026-12-12/063005Z.json.gz");
  });
});
