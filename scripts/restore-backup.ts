/**
 * Restore a database backup (seminer-backup/2, .json.gz from Admin > Yedekler or R2).
 *
 *   DATABASE_URL=postgres://... npx tsx scripts/restore-backup.ts <file.json.gz> [--wipe] [--yes]
 *
 * Safe default: runs migrations, then refuses if the target already has rows. Recommended:
 * restore into a NEW Neon branch / database, check it, then point Hyperdrive at it.
 * --wipe empties the target tables first (only with --yes). Everything runs in one transaction.
 * Over Neon HTTPS only networks: use a local Postgres or a direct connection (port 5432).
 */
import { readFileSync } from "node:fs";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDb } from "../src/db";
import { decodeSnapshot, restoreSnapshot } from "../src/lib/backup";

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith("--"));
  const wipe = args.includes("--wipe");
  const yes = args.includes("--yes");
  const url = process.env.DATABASE_URL;
  if (!file || !url) throw new Error("usage: DATABASE_URL=... tsx scripts/restore-backup.ts <file> [--wipe] [--yes]");
  if (wipe && !yes) throw new Error("--wipe deletes the current data in the target: add --yes to confirm");
  const snap = await decodeSnapshot(new Uint8Array(readFileSync(file)));
  console.log(`backup ${snap.createdAt} (app ${snap.version}, migration ${snap.migration ?? "?"})`);
  console.table(snap.counts);
  const db = createDb(url);
  await migrate(db, { migrationsFolder: "drizzle" });
  const restored = await restoreSnapshot(db, snap, { wipe });
  console.log("restored", restored);
  process.exit(0);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
