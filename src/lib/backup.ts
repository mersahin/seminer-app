import { sql } from "drizzle-orm";
import type { DB } from "@/db";
import { APP_VERSION } from "./version";

/**
 * Logical backups of the whole database (every table in schema "public").
 * Format "seminer-backup/2": gzip-compressed JSON, verified after upload, restorable with
 * restoreSnapshot() / scripts/restore-backup.ts into a database migrated to the same schema.
 */
export const BACKUP_FORMAT = "seminer-backup/2";

export type Snapshot = {
  format: typeof BACKUP_FORMAT;
  version: string;
  createdAt: string;
  /** Last applied drizzle migration (created_at in ms), to restore onto the matching schema. */
  migration: string | null;
  /** Tables in foreign-key order (parents first). */
  tables: string[];
  counts: Record<string, number>;
  data: Record<string, Record<string, unknown>[]>;
};

const IDENT = /^[a-z_][a-z0-9_]*$/;
const q = (t: string) => {
  if (!IDENT.test(t)) throw new Error(`unsafe table name: ${t}`);
  return `"${t}"`;
};

/** All base tables in public, parents before children (topological order over foreign keys). */
export async function listTables(db: DB): Promise<string[]> {
  const tables = (await db.execute<{ t: string }>(sql`
    select table_name t from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1
  `)).map((r) => r.t);
  const edges = await db.execute<{ child: string; parent: string }>(sql`
    select c.conrelid::regclass::text child, c.confrelid::regclass::text parent
    from pg_constraint c join pg_namespace n on n.oid = c.connamespace
    where c.contype = 'f' and n.nspname = 'public'
  `);
  const strip = (s: string) => s.replace(/^public\./, "").replace(/"/g, "");
  const deps = new Map(tables.map((t) => [t, new Set<string>()]));
  for (const e of edges) {
    const c = strip(e.child);
    const p = strip(e.parent);
    if (c !== p && deps.has(c) && deps.has(p)) deps.get(c)!.add(p);
  }
  const out: string[] = [];
  const seen = new Set<string>();
  const visit = (t: string, stack: Set<string>) => {
    if (seen.has(t)) return;
    if (stack.has(t)) return; // cycle: order does not matter, inserts run with deferred checks off anyway
    stack.add(t);
    for (const p of deps.get(t) ?? []) visit(p, stack);
    stack.delete(t);
    seen.add(t);
    out.push(t);
  };
  for (const t of tables) visit(t, new Set());
  return out;
}

async function lastMigration(db: DB): Promise<string | null> {
  try {
    const [r] = await db.execute<{ m: string | null }>(sql`select max(created_at)::text m from drizzle.__drizzle_migrations`);
    return r?.m ?? null;
  } catch {
    return null;
  }
}

/** Reads every table in one REPEATABLE READ transaction, so the snapshot is consistent. */
export async function createSnapshot(db: DB, now = new Date()): Promise<Snapshot> {
  return db.transaction(
    async (tx) => {
      const t = tx as unknown as DB;
      const tables = await listTables(t);
      const data: Snapshot["data"] = {};
      const counts: Record<string, number> = {};
      for (const name of tables) {
        // to_jsonb keeps exact Postgres values (timestamps with zone, numerics, jsonb) as JSON.
        const rows = await t.execute<{ r: Record<string, unknown> }>(sql.raw(`select to_jsonb(x) r from ${q(name)} x`));
        data[name] = rows.map((r) => r.r);
        counts[name] = rows.length;
      }
      return { format: BACKUP_FORMAT, version: APP_VERSION, createdAt: now.toISOString(), migration: await lastMigration(t), tables, counts, data };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

/**
 * Restores a snapshot into an already migrated database, in one transaction.
 * With wipe=false it refuses to touch a database that already has rows.
 */
export async function restoreSnapshot(db: DB, snap: Snapshot, opts: { wipe?: boolean } = {}): Promise<Record<string, number>> {
  if (snap.format !== BACKUP_FORMAT && snap.format !== ("seminer-backup/1" as string)) throw new Error(`unknown backup format ${snap.format}`);
  const order = snap.tables ?? Object.keys(snap.data);
  return db.transaction(async (tx) => {
    const t = tx as unknown as DB;
    const existing = new Set(await listTables(t));
    const missing = order.filter((n) => !existing.has(n));
    if (missing.length) throw new Error(`target is missing tables (run migrations first): ${missing.join(", ")}`);
    if (!opts.wipe) {
      for (const n of order) {
        const [r] = await t.execute<{ n: number }>(sql.raw(`select count(*)::int n from ${q(n)}`));
        if (r.n > 0) throw new Error(`target table ${n} is not empty (use wipe)`);
      }
    } else {
      await t.execute(sql.raw(`truncate ${order.map(q).join(", ")} cascade`));
    }
    const restored: Record<string, number> = {};
    for (const n of order) {
      const rows = snap.data[n] ?? [];
      for (let i = 0; i < rows.length; i += 500) {
        const chunk = JSON.stringify(rows.slice(i, i + 500));
        await t.execute(sql`insert into ${sql.raw(q(n))} select * from jsonb_populate_recordset(null::${sql.raw(q(n))}, ${chunk}::jsonb)`);
      }
      restored[n] = rows.length;
      // bigserial ids: move the sequence past the restored rows.
      const seqs = await t.execute<{ col: string; seq: string }>(sql`
        select a.attname col, pg_get_serial_sequence(${`public.${n}`}, a.attname) seq
        from pg_attribute a where a.attrelid = ${`public.${n}`}::regclass and a.attnum > 0 and not a.attisdropped
      `);
      for (const s of seqs) {
        if (!s.seq) continue;
        await t.execute(sql.raw(`select setval('${s.seq.replace(/'/g, "''")}', coalesce((select max("${s.col}") from ${q(n)}), 0) + 1, false)`));
      }
    }
    return restored;
  });
}

// ---------- encoding ----------

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

export const gzip = (bytes: Uint8Array) => pipe(bytes, new CompressionStream("gzip"));
export const gunzip = (bytes: Uint8Array) => pipe(bytes, new DecompressionStream("gzip"));

export async function encodeSnapshot(s: Snapshot): Promise<{ body: Uint8Array; sha256: string; rawBytes: number }> {
  const raw = new TextEncoder().encode(JSON.stringify(s));
  const body = await gzip(raw);
  return { body, sha256: await sha256Hex(body), rawBytes: raw.length };
}

export async function decodeSnapshot(body: Uint8Array): Promise<Snapshot> {
  const gz = body[0] === 0x1f && body[1] === 0x8b;
  const raw = gz ? await gunzip(body) : body;
  return JSON.parse(new TextDecoder().decode(raw)) as Snapshot;
}

/** Same tables and row counts? Used to verify an uploaded backup by reading it back. */
export function sameCounts(a: Record<string, number>, b: Record<string, number>): boolean {
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);
}
