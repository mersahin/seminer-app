import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { log } from "@/lib/log";
import { APP_VERSION, BUILT_AT } from "@/lib/version";

/** Public liveness/readiness probe for uptime monitoring. No internals in the response. */
export async function GET() {
  const t0 = Date.now();
  try {
    await getDb().execute(sql`select 1`);
    return Response.json({ ok: true, db: { ok: true, ms: Date.now() - t0 }, version: APP_VERSION, builtAt: BUILT_AT }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    log.error("health check failed", { error: e, ms: Date.now() - t0 });
    return Response.json({ ok: false, db: { ok: false }, version: APP_VERSION }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
