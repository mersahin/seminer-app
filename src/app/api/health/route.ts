import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { log } from "@/lib/log";
import { APP_VERSION, BUILT_AT } from "@/lib/version";

/** Public liveness/readiness probe for uptime monitoring. No internals in the response. */
export async function GET(req: Request) {
  const t0 = Date.now();
  // ?parallel=N (max 8): run N queries at once, to check the Workers DB connection setup under
  // concurrency (a page that ran more queries in parallel than the pool size hung on 10 Dec).
  const n = Math.min(8, Math.max(1, Number(new URL(req.url).searchParams.get("parallel")) || 1));
  try {
    const db = getDb();
    await Promise.race([
      // distinct statements with parameters, like a real page (each becomes its own prepared statement)
      Promise.all(Array.from({ length: n }, (_, i) => db.execute(sql`select ${i}::int + ${sql.raw(String(i))} as v`))),
      new Promise((_, rej) => setTimeout(() => rej(new Error(`db timeout (parallel=${n})`)), 8000)),
    ]);
    return Response.json({ ok: true, db: { ok: true, ms: Date.now() - t0 }, version: APP_VERSION, builtAt: BUILT_AT }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    log.error("health check failed", { error: e, ms: Date.now() - t0 });
    return Response.json({ ok: false, db: { ok: false }, version: APP_VERSION }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
