import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { DB } from "@/db";
import { audit, type AuditActor } from "./audit";
import { createSnapshot, decodeSnapshot, encodeSnapshot, sameCounts, sha256Hex } from "./backup";
import { log } from "./log";
import { clearAlerts, setState } from "./ops";

/** Minimal R2 binding surface we use. */
type R2Object = { key: string; size: number; uploaded: Date; customMetadata?: Record<string, string> };
type R2Body = R2Object & { arrayBuffer(): Promise<ArrayBuffer> };
export type R2Bucket = {
  put(key: string, value: Uint8Array, opts?: { httpMetadata?: Record<string, string>; customMetadata?: Record<string, string> }): Promise<R2Object | null>;
  get(key: string): Promise<R2Body | null>;
  list(opts?: { prefix?: string; cursor?: string; limit?: number; include?: ("customMetadata" | "httpMetadata")[] }): Promise<{ objects: R2Object[]; truncated: boolean; cursor?: string }>;
  delete(keys: string | string[]): Promise<void>;
};

export function backupBucket(): R2Bucket | null {
  try {
    const b = (getCloudflareContext().env as unknown as { BACKUP_BUCKET?: R2Bucket }).BACKUP_BUCKET;
    return b ?? null;
  } catch {
    return null;
  }
}

const DAY = 86_400_000;
/** Every backup is kept 30 days; the first backup of each month is kept 12 months. */
export const KEEP_ALL_DAYS = 30;
export const KEEP_MONTHLY_DAYS = 365;

export function backupKey(d: Date) {
  const iso = d.toISOString(); // 2026-12-12T06:30:00.000Z
  return `db/${iso.slice(0, 10)}/${iso.slice(11, 19).replace(/:/g, "")}Z.json.gz`;
}

/** Which keys to delete under the retention policy (pure, unit-tested). */
export function expiredKeys(objects: { key: string; uploaded: Date }[], now: Date): string[] {
  const sorted = [...objects].sort((a, b) => a.uploaded.getTime() - b.uploaded.getTime());
  const firstOfMonth = new Set<string>();
  const months = new Set<string>();
  for (const o of sorted) {
    const m = o.uploaded.toISOString().slice(0, 7);
    if (!months.has(m)) {
      months.add(m);
      firstOfMonth.add(o.key);
    }
  }
  return sorted
    .filter((o) => {
      const age = now.getTime() - o.uploaded.getTime();
      if (age <= KEEP_ALL_DAYS * DAY) return false;
      if (age <= KEEP_MONTHLY_DAYS * DAY && firstOfMonth.has(o.key)) return false;
      return true;
    })
    .map((o) => o.key);
}

export async function listAllBackups(bucket: R2Bucket): Promise<R2Object[]> {
  const out: R2Object[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: "db/", cursor, include: ["customMetadata"] });
    out.push(...page.objects.map((o) => ({ ...o, uploaded: new Date(o.uploaded) })));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return out.sort((a, b) => b.uploaded.getTime() - a.uploaded.getTime());
}

export type BackupResult = { key: string; bytes: number; rawBytes: number; sha256: string; counts: Record<string, number>; rows: number; verified: true; deleted: number; ms: number };

/**
 * Snapshot -> gzip -> R2 -> read back -> checksum + parse + row counts compared -> retention.
 * Throws on any mismatch; the caller alerts.
 */
export async function runBackup(db: DB, bucket: R2Bucket, opts: { actor: AuditActor; reason: string; now?: Date }): Promise<BackupResult> {
  const t0 = Date.now();
  const now = opts.now ?? new Date();
  try {
    const snap = await createSnapshot(db, now);
    const { body, sha256, rawBytes } = await encodeSnapshot(snap);
    const rows = Object.values(snap.counts).reduce((a, b) => a + b, 0);
    const key = backupKey(now);
    await bucket.put(key, body, {
      httpMetadata: { contentType: "application/gzip" },
      customMetadata: { sha256, counts: JSON.stringify(snap.counts), rows: String(rows), rawBytes: String(rawBytes), version: snap.version, migration: snap.migration ?? "", reason: opts.reason },
    });

    // Verify: what is stored must be byte-identical and decode to the same tables and counts.
    const back = await bucket.get(key);
    if (!back) throw new Error(`verify: ${key} not found after upload`);
    const stored = new Uint8Array(await back.arrayBuffer());
    if ((await sha256Hex(stored)) !== sha256) throw new Error(`verify: checksum mismatch for ${key}`);
    const decoded = await decodeSnapshot(stored);
    const decodedCounts = Object.fromEntries(Object.entries(decoded.data).map(([k, v]) => [k, v.length]));
    if (!sameCounts(decodedCounts, snap.counts)) throw new Error(`verify: row counts differ for ${key}`);

    const old = expiredKeys(await listAllBackups(bucket), now);
    if (old.length) await bucket.delete(old);

    const result: BackupResult = { key, bytes: body.length, rawBytes, sha256, counts: snap.counts, rows, verified: true, deleted: old.length, ms: Date.now() - t0 };
    await setState(db, "backup.last", { ...result, counts: snap.counts, at: now.toISOString() });
    // A good backup ends any open backup alert right away (banner + no repeat mail), not at the next ops run.
    await clearAlerts(db, ["backup.stale", "backup.disabled"]);
    await audit({ actor: opts.actor, action: "backup.created", entityType: "backup", entityId: key, details: { bytes: result.bytes, rows, deleted: old.length, reason: opts.reason, ms: result.ms } });
    log.info("backup stored and verified", { key, bytes: result.bytes, rows, deleted: old.length, ms: result.ms });
    return result;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await setState(db, "backup.lastError", { message, at: now.toISOString(), reason: opts.reason }).catch(() => {});
    await audit({ actor: opts.actor, action: "backup.failed", level: "error", entityType: "backup", details: { message, reason: opts.reason } });
    throw e;
  }
}
