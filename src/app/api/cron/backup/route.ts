import { getDb } from "@/db";
import { backupBucket, runBackup } from "@/lib/backup-store";
import { isCronRequest } from "@/lib/cron-auth";
import { errorText } from "@/lib/ops";

/**
 * Database backup, every 4 hours from the Worker cron (worker.ts). Only callable with Bearer CRON_SECRET.
 * Snapshot of every table -> gzip -> private R2 bucket -> read back and verified -> retention.
 * Complements Neon's own point-in-time restore. Restore: scripts/restore-backup.ts.
 */
export async function GET(req: Request) {
  if (!isCronRequest(req)) return new Response("Forbidden", { status: 403 });
  const bucket = backupBucket();
  if (!bucket) return Response.json({ ok: false, skipped: true, error: "BACKUP_BUCKET not bound" }, { status: 503 });
  try {
    const result = await runBackup(getDb(), bucket, { actor: { type: "system" }, reason: "cron" });
    return Response.json({ ok: true, ...result });
  } catch (e) {
    return Response.json({ ok: false, error: errorText(e) }, { status: 500 });
  }
}
