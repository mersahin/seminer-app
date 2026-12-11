import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { audit } from "@/lib/audit";
import { isCronRequest } from "@/lib/cron-auth";
import { log } from "@/lib/log";
import { setState } from "@/lib/ops";
import { APP_VERSION } from "@/lib/version";

// Business tables in restore order. link_clicks/audit_log are logs, kept out of the nightly snapshot.
const TABLES = ["tenants", "admin_users", "consultants", "seminars", "seminar_consultants", "registrations", "email_messages", "inbox_messages"] as const;

/**
 * Nightly logical backup. Only reachable from the Worker's own cron (Bearer CRON_SECRET);
 * worker.ts stores the JSON in the private R2 bucket. Complements Neon's point-in-time restore.
 */
export async function GET(req: Request) {
  if (!isCronRequest(req)) return new Response("Forbidden", { status: 403 });
  const db = getDb();
  const data: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};
  for (const t of TABLES) {
    const rows = await db.execute(sql.raw(`select * from ${t}`));
    data[t] = [...rows];
    counts[t] = rows.length;
  }
  const createdAt = new Date().toISOString();
  return new Response(JSON.stringify({ format: "seminer-backup/1", version: APP_VERSION, createdAt, counts, data }), {
    headers: { "content-type": "application/json", "x-backup-counts": JSON.stringify(counts) },
  });
}

/** Called by worker.ts after the object was written. */
export async function POST(req: Request) {
  if (!isCronRequest(req)) return new Response("Forbidden", { status: 403 });
  const body = (await req.json()) as { key: string; bytes: number; counts: Record<string, number>; deleted: number };
  const db = getDb();
  await setState(db, "backup.last", body);
  await audit({ actor: { type: "system" }, action: "backup.created", entityType: "backup", entityId: body.key, details: body });
  log.info("backup stored", body);
  return Response.json({ ok: true });
}
