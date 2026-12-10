import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { cache } from "react";
import * as schema from "./schema";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getEnv } from "@/lib/env";

export type DB = PostgresJsDatabase<typeof schema>;

export function createDb(connectionString: string, opts: { max?: number } = {}): DB {
  const client = postgres(connectionString, {
    max: opts.max ?? 5,
    // Hyperdrive does its own pooling; prepared statements are fine with it.
    fetch_types: false,
    // Fail instead of hanging forever if a connection cannot be opened.
    connect_timeout: 10,
  });
  return drizzle(client, { schema });
}

/**
 * One client per request. On Workers, I/O objects cannot be shared across requests,
 * so we must not keep a module-level client there.
 */
const isWorkers = typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
const perRequest = new WeakMap<object, DB>();
const g = globalThis as unknown as { __seminerDb?: DB };

export const getDb = cache((): DB => {
  const env = getEnv();
  const url = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL / HYPERDRIVE not configured");
  // Workers: sockets cannot be shared across requests -> one client per request.
  if (isWorkers) {
    let key: object | undefined;
    try {
      key = getCloudflareContext().ctx as unknown as object;
    } catch {}
    // One socket per request (postgres.js pipelines queries on it; Hyperdrive pools behind it).
    // Workers allow only 6 simultaneous outgoing connections per request and queue the rest until
    // one closes. Pool sockets never close during the request, so a page running 7 queries in
    // parallel (seminar detail) opened 5+ sockets and the next connect waited forever: the page
    // and every "save" that redirects to it hung (live incident 10 Dec).
    if (!key) return createDb(url, { max: 1 });
    let db = perRequest.get(key);
    if (!db) perRequest.set(key, (db = createDb(url, { max: 1 })));
    return db;
  }
  // Node (dev, tests, scripts): one shared pool for the process.
  return (g.__seminerDb ??= createDb(url));
});

export { schema };
